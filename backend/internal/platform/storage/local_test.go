package storage

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestLocalStorageSaveReadDeleteAndTraversal(t *testing.T) {
	dir := t.TempDir()
	st, err := NewLocalStorage(dir)
	if err != nil {
		t.Fatalf("NewLocalStorage: %v", err)
	}

	// Valid save
	payload := []byte("\x89PNG\r\n\x1a\nfake-png-content")
	url, err := st.Save(context.Background(), "avatars/user-1.png", payload)
	if err != nil {
		t.Fatalf("Save: %v", err)
	}
	if url != "/uploads/avatars/user-1.png" {
		t.Fatalf("unexpected public URL: %s", url)
	}

	absPath, err := st.ResolveSafePath("avatars/user-1.png")
	if err != nil {
		t.Fatalf("ResolveSafePath: %v", err)
	}
	got, err := os.ReadFile(absPath)
	if err != nil || string(got) != string(payload) {
		t.Fatalf("stored file mismatch: err=%v", err)
	}

	// Traversal checks
	for _, bad := range []string{"../etc/passwd", "avatars/../../secret", "..", "."} {
		if _, err := st.ResolveSafePath(bad); !errors.Is(err, ErrInvalidPath) {
			t.Fatalf("expected ErrInvalidPath for %q, got %v", bad, err)
		}
		if _, err := st.Save(context.Background(), bad, payload); !errors.Is(err, ErrInvalidPath) {
			t.Fatalf("expected ErrInvalidPath on Save(%q), got %v", bad, err)
		}
	}

	// Delete
	if err := st.Delete(context.Background(), "avatars/user-1.png"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "avatars", "user-1.png")); !os.IsNotExist(err) {
		t.Fatalf("expected file to be deleted")
	}
}

func TestValidateImageBytes(t *testing.T) {
	png := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00}
	ext, err := ValidateImageBytes(png, 1024)
	if err != nil || ext != ".png" {
		t.Fatalf("expected .png, got ext=%s err=%v", ext, err)
	}

	if _, err := ValidateImageBytes(png, 4); !errors.Is(err, ErrFileTooLarge) {
		t.Fatalf("expected ErrFileTooLarge, got %v", err)
	}

	if _, err := ValidateImageBytes([]byte("<html>not an image</html>"), 1024); !errors.Is(err, ErrUnsupportedType) {
		t.Fatalf("expected ErrUnsupportedType, got %v", err)
	}
}
