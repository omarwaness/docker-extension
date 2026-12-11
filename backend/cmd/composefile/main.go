// composefile reads and safely rewrites a compose file on the host. Docker Desktop copies it to the host (see
// metadata.json) and the UI runs it with ddClient.extension.host.cli.exec, because neither the UI nor the
// backend container can reach the user's files.
//
// Paths and content are passed as unpadded base64url so no argument ever needs shell quoting. Content is sent
// in chunks because the host exec API only takes arguments (no stdin) and command lines are limited in size.
//
//	composefile read   <path>                     → {"content": "...", "sha256": "..."} on stdout
//	composefile write  <path> <tmpId> <chunk>     appends a chunk of the new content to a temp file next to it
//	composefile commit <path> <tmpId> <sha256>    replaces the file with the temp file, if it still has <sha256>
//	composefile abort  <path> <tmpId>             removes the temp file
//
// commit keeps the previous version as <path>.bak. Exit codes: 1 error, 2 the file changed since it was read.
package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
)

const exitChanged = 2

var tmpIDPattern = regexp.MustCompile(`^[A-Za-z0-9]{1,32}$`)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		var changed changedError
		if errors.As(err, &changed) {
			os.Exit(exitChanged)
		}
		os.Exit(1)
	}
}

type changedError struct{}

func (changedError) Error() string {
	return "the compose file was changed on disk since it was read; review it and try again"
}

func run(args []string) error {
	if len(args) < 2 {
		return errors.New("usage: composefile read|write|commit|abort <path> ...")
	}
	rawPath, err := decode(args[1])
	if err != nil {
		return fmt.Errorf("bad path argument: %w", err)
	}
	path := filepath.Clean(string(rawPath))
	want := map[string]int{"read": 2, "write": 4, "commit": 4, "abort": 3}[args[0]]
	if want == 0 {
		return fmt.Errorf("unknown command %q", args[0])
	}
	if len(args) != want {
		return fmt.Errorf("%s takes %d arguments", args[0], want-1)
	}

	switch args[0] {
	case "read":
		return read(path)
	}
	tmp, err := tmpPath(path, args[2])
	if err != nil {
		return err
	}
	switch args[0] {
	case "write":
		return appendChunk(tmp, args[3])
	case "commit":
		return commit(path, tmp, args[3])
	default: // abort
		if err := os.Remove(tmp); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
}

func decode(s string) ([]byte, error) { return base64.RawURLEncoding.DecodeString(s) }

func hash(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func read(path string) error {
	content, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]string{"content": string(content), "sha256": hash(content)})
}

// tmpPath is a hidden file in the same folder, so the final rename stays on one file system and is atomic.
func tmpPath(path, id string) (string, error) {
	if !tmpIDPattern.MatchString(id) {
		return "", errors.New("bad temp id")
	}
	return filepath.Join(filepath.Dir(path), "."+filepath.Base(path)+"."+id+".tmp"), nil
}

func appendChunk(tmp, chunk string) error {
	data, err := decode(chunk)
	if err != nil {
		return fmt.Errorf("bad content chunk: %w", err)
	}
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

func commit(path, tmp, expected string) (err error) {
	defer func() {
		if err != nil {
			os.Remove(tmp)
		}
	}()
	current, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if hash(current) != expected {
		return changedError{}
	}
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if err := os.WriteFile(path+".bak", current, info.Mode().Perm()); err != nil {
		return fmt.Errorf("could not save a backup: %w", err)
	}
	if err := os.Chmod(tmp, info.Mode().Perm()); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
