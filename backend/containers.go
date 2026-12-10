package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"time"

	"github.com/labstack/echo/v4"
)

// dockerSocket is Docker Desktop's VM-side socket (`/var/run/docker.sock.raw`), mounted here by docker-compose.yaml.
// Containers created through it are not labelled as belonging to this extension, unlike containers the UI creates
// with ddClient.docker.cli: those are hidden from Docker Desktop's Containers page and removed when the extension is
// updated or uninstalled.
const dockerSocket = "/var/run/docker.sock"

var docker = &http.Client{
	Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "unix", dockerSocket)
		},
	},
	// Creating and starting a container is quick; pulling happens in the UI beforehand.
	Timeout: 60 * time.Second,
}

// dockerCall sends a request to the Docker Engine API and decodes a JSON response into out (if not nil).
// A non-2xx response becomes an error carrying the engine's own message.
func dockerCall(ctx context.Context, method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, "http://docker"+path, reader)
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := docker.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		var engineErr struct{ Message string }
		if json.Unmarshal(data, &engineErr) == nil && engineErr.Message != "" {
			return fmt.Errorf("%s", engineErr.Message)
		}
		return fmt.Errorf("docker %s %s: %s", method, path, resp.Status)
	}
	if out != nil && len(data) > 0 {
		return json.Unmarshal(data, out)
	}
	return nil
}

// CreateRequest is POST /containers: an Engine API container create body (Config with HostConfig and
// NetworkingConfig inside, passed through as-is) plus the name, and whether to start the container.
type CreateRequest struct {
	Name   string          `json:"name"`
	Config json.RawMessage `json:"config"`
	Start  bool            `json:"start"`
}

type CreateResponse struct {
	ID string `json:"id"`
}

// createContainer creates (and optionally starts) a container. If it can't be started it is removed again,
// so a failed request leaves nothing behind.
func createContainer(c echo.Context) error {
	var req CreateRequest
	if err := c.Bind(&req); err != nil || len(req.Config) == 0 {
		return c.JSON(http.StatusBadRequest, HTTPMessageBody{Message: "expected {name, config, start}"})
	}
	ctx := c.Request().Context()

	path := "/containers/create"
	if req.Name != "" {
		path += "?name=" + url.QueryEscape(req.Name)
	}
	var created struct{ Id string }
	if err := dockerCall(ctx, http.MethodPost, path, req.Config, &created); err != nil {
		return c.JSON(http.StatusInternalServerError, HTTPMessageBody{Message: err.Error()})
	}

	if req.Start {
		if err := dockerCall(ctx, http.MethodPost, "/containers/"+created.Id+"/start", nil, nil); err != nil {
			_ = dockerCall(context.Background(), http.MethodDelete, "/containers/"+created.Id+"?force=1", nil, nil)
			return c.JSON(http.StatusInternalServerError, HTTPMessageBody{Message: err.Error()})
		}
	}
	logger.Infof("created container %s (%s), started: %v", req.Name, created.Id, req.Start)
	return c.JSON(http.StatusOK, CreateResponse{ID: created.Id})
}
