package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func enc(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }

// setup writes a compose file in a temp folder and returns its path.
func setup(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "compose.yaml")
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

// captureStdout runs fn and returns what it printed.
func captureStdout(t *testing.T, fn func() error) (string, error) {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	old := os.Stdout
	os.Stdout = w
	runErr := fn()
	w.Close()
	os.Stdout = old
	out, _ := io.ReadAll(r)
	return string(out), runErr
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// tempFiles lists leftover temp files next to path.
func tempFiles(t *testing.T, path string) []string {
	t.Helper()
	matches, _ := filepath.Glob(filepath.Join(filepath.Dir(path), ".*.tmp"))
	return matches
}

func TestRead(t *testing.T) {
	path := setup(t, "services:\n  web:\n    image: nginx\n")
	out, err := captureStdout(t, func() error { return run([]string{"read", enc(path)}) })
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]string
	if err := json.Unmarshal([]byte(out), &got); err != nil {
		t.Fatalf("output is not JSON: %q", out)
	}
	if got["content"] != "services:\n  web:\n    image: nginx\n" {
		t.Errorf("content = %q", got["content"])
	}
	if got["sha256"] != hash([]byte(got["content"])) {
		t.Errorf("sha256 = %q", got["sha256"])
	}
}

func TestReadMissingFile(t *testing.T) {
	_, err := captureStdout(t, func() error { return run([]string{"read", enc(filepath.Join(t.TempDir(), "nope.yaml"))}) })
	if !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("err = %v, want not exist", err)
	}
}

func TestWriteAndCommit(t *testing.T) {
	original := "services: {}\n"
	path := setup(t, original)
	next := "services:\n  web:\n    image: nginx\n"
	for _, chunk := range []string{next[:10], next[10:]} {
		if err := run([]string{"write", enc(path), "abc123", enc(chunk)}); err != nil {
			t.Fatal(err)
		}
	}
	if readFile(t, path) != original {
		t.Fatal("file changed before commit")
	}
	if err := run([]string{"commit", enc(path), "abc123", hash([]byte(original))}); err != nil {
		t.Fatal(err)
	}
	if got := readFile(t, path); got != next {
		t.Errorf("file = %q, want %q", got, next)
	}
	if got := readFile(t, path+".bak"); got != original {
		t.Errorf("backup = %q, want %q", got, original)
	}
	if left := tempFiles(t, path); len(left) > 0 {
		t.Errorf("temp files left: %v", left)
	}
}

func TestCommitRefusesChangedFile(t *testing.T) {
	path := setup(t, "v1\n")
	readHash := hash([]byte("v1\n"))
	if err := os.WriteFile(path, []byte("edited elsewhere\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"write", enc(path), "t1", enc("v2\n")}); err != nil {
		t.Fatal(err)
	}
	err := run([]string{"commit", enc(path), "t1", readHash})
	var changed changedError
	if !errors.As(err, &changed) {
		t.Fatalf("err = %v, want changedError", err)
	}
	if got := readFile(t, path); got != "edited elsewhere\n" {
		t.Errorf("file = %q, should be untouched", got)
	}
	if _, err := os.Stat(path + ".bak"); !errors.Is(err, os.ErrNotExist) {
		t.Error("a backup was written for a refused commit")
	}
	if left := tempFiles(t, path); len(left) > 0 {
		t.Errorf("temp files left: %v", left)
	}
}

func TestAbort(t *testing.T) {
	path := setup(t, "x\n")
	if err := run([]string{"write", enc(path), "t1", enc("y")}); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"abort", enc(path), "t1"}); err != nil {
		t.Fatal(err)
	}
	if left := tempFiles(t, path); len(left) > 0 {
		t.Errorf("temp files left: %v", left)
	}
	// Aborting twice is fine.
	if err := run([]string{"abort", enc(path), "t1"}); err != nil {
		t.Errorf("second abort: %v", err)
	}
}

func TestBadArguments(t *testing.T) {
	path := enc(filepath.Join(t.TempDir(), "compose.yaml"))
	cases := map[string][]string{
		"no args":         {},
		"unknown command": {"delete", path},
		"bad base64 path": {"read", "!!!"},
		"too few args":    {"write", path, "t1"},
		"too many args":   {"read", path, "extra"},
		"bad temp id":     {"write", path, "../evil", enc("x")},
		"long temp id":    {"abort", path, strings.Repeat("a", 33)},
		"bad chunk":       {"write", path, "t1", "!!!"},
	}
	for name, args := range cases {
		t.Run(name, func(t *testing.T) {
			if err := run(args); err == nil {
				t.Errorf("run(%v) succeeded, want an error", args)
			}
		})
	}
}

func TestTmpPathStaysNextToFile(t *testing.T) {
	dir := t.TempDir()
	tmp, err := tmpPath(filepath.Join(dir, "compose.yaml"), "abc")
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Dir(tmp) != dir || filepath.Base(tmp) != ".compose.yaml.abc.tmp" {
		t.Errorf("tmpPath = %q", tmp)
	}
}
