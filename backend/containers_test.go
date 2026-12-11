package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/labstack/echo/v4"
)

// engineCall is one request the fake Docker Engine received.
type engineCall struct {
	Method, Path, Query, Body string
}

// fakeEngine points the docker client at a test server that answers with handler, and records every call.
func fakeEngine(t *testing.T, handler func(call engineCall, w http.ResponseWriter)) *[]engineCall {
	t.Helper()
	var mu sync.Mutex
	calls := &[]engineCall{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		call := engineCall{r.Method, r.URL.Path, r.URL.RawQuery, string(body)}
		mu.Lock()
		*calls = append(*calls, call)
		mu.Unlock()
		handler(call, w)
	}))
	t.Cleanup(srv.Close)

	old := docker
	docker = &http.Client{Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "tcp", srv.Listener.Addr().String())
		},
	}}
	t.Cleanup(func() { docker = old })
	return calls
}

func postContainers(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/containers", strings.NewReader(body))
	req.Header.Set(echo.HeaderContentType, echo.MIMEApplicationJSON)
	rec := httptest.NewRecorder()
	if err := createContainer(echo.New().NewContext(req, rec)); err != nil {
		t.Fatal(err)
	}
	return rec
}

func message(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var body HTTPMessageBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("response is not a message: %q", rec.Body.String())
	}
	return body.Message
}

func TestCreateContainerRejectsBadRequests(t *testing.T) {
	calls := fakeEngine(t, func(engineCall, http.ResponseWriter) {})
	for _, body := range []string{`not json`, `{"name": "web"}`} {
		rec := postContainers(t, body)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", body, rec.Code)
		}
	}
	if len(*calls) != 0 {
		t.Errorf("engine was called: %v", *calls)
	}
}

func TestCreateAndStart(t *testing.T) {
	calls := fakeEngine(t, func(call engineCall, w http.ResponseWriter) {
		if call.Path == "/containers/create" {
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"Id":"abc123","Warnings":[]}`))
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	rec := postContainers(t, `{"name":"my web","config":{"Image":"nginx","Env":["A=1"]},"start":true}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var resp CreateResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	if resp.ID != "abc123" {
		t.Errorf("id = %q", resp.ID)
	}
	if len(*calls) != 2 {
		t.Fatalf("calls = %v", *calls)
	}
	create, start := (*calls)[0], (*calls)[1]
	if create.Method != http.MethodPost || create.Query != "name=my+web" {
		t.Errorf("create call = %+v", create)
	}
	if create.Body != `{"Image":"nginx","Env":["A=1"]}` {
		t.Errorf("config not passed through as-is: %s", create.Body)
	}
	if start.Method != http.MethodPost || start.Path != "/containers/abc123/start" {
		t.Errorf("start call = %+v", start)
	}
}

func TestCreateWithoutStartOrName(t *testing.T) {
	calls := fakeEngine(t, func(_ engineCall, w http.ResponseWriter) {
		_, _ = w.Write([]byte(`{"Id":"abc"}`))
	})
	rec := postContainers(t, `{"config":{"Image":"nginx"}}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	if len(*calls) != 1 || (*calls)[0].Query != "" {
		t.Errorf("calls = %v", *calls)
	}
}

func TestCreateReportsEngineError(t *testing.T) {
	fakeEngine(t, func(_ engineCall, w http.ResponseWriter) {
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"message":"Conflict. The container name \"/web\" is already in use"}`))
	})
	rec := postContainers(t, `{"name":"web","config":{"Image":"nginx"}}`)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status %d", rec.Code)
	}
	if got := message(t, rec); !strings.Contains(got, "already in use") {
		t.Errorf("message = %q", got)
	}
}

func TestFailedStartRemovesContainer(t *testing.T) {
	calls := fakeEngine(t, func(call engineCall, w http.ResponseWriter) {
		switch {
		case call.Path == "/containers/create":
			_, _ = w.Write([]byte(`{"Id":"abc"}`))
		case strings.HasSuffix(call.Path, "/start"):
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte(`{"message":"port is already allocated"}`))
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	})
	rec := postContainers(t, `{"config":{"Image":"nginx"},"start":true}`)
	if rec.Code != http.StatusInternalServerError || message(t, rec) != "port is already allocated" {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	if len(*calls) != 3 {
		t.Fatalf("calls = %v", *calls)
	}
	del := (*calls)[2]
	if del.Method != http.MethodDelete || del.Path != "/containers/abc" || del.Query != "force=1" {
		t.Errorf("cleanup call = %+v", del)
	}
}

func TestDockerCallWithoutEngineMessage(t *testing.T) {
	fakeEngine(t, func(_ engineCall, w http.ResponseWriter) {
		w.WriteHeader(http.StatusBadGateway)
	})
	err := dockerCall(context.Background(), http.MethodGet, "/info", nil, nil)
	if err == nil || !strings.Contains(err.Error(), "502") {
		t.Errorf("err = %v", err)
	}
}
