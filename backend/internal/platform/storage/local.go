package storage

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

var (
	ErrInvalidPath     = errors.New("invalid storage path")
	ErrFileTooLarge    = errors.New("file exceeds maximum allowed size")
	ErrUnsupportedType = errors.New("unsupported file type")
)

type LocalStorage struct {
	baseDir    string
	absBaseDir string
}

func NewLocalStorage(baseDir string) (*LocalStorage, error) {
	if strings.TrimSpace(baseDir) == "" {
		baseDir = "./uploads"
	}
	if err := os.MkdirAll(baseDir, 0o755); err != nil {
		return nil, fmt.Errorf("create upload dir: %w", err)
	}
	abs, err := filepath.Abs(baseDir)
	if err != nil {
		return nil, fmt.Errorf("resolve upload dir: %w", err)
	}
	return &LocalStorage{
		baseDir:    baseDir,
		absBaseDir: abs,
	}, nil
}

func (l *LocalStorage) BaseDir() string {
	return l.absBaseDir
}

func (l *LocalStorage) ResolveSafePath(relPath string) (string, error) {
	cleaned := filepath.Clean(strings.TrimLeft(relPath, "/\\"))
	if cleaned == "." || cleaned == "" || strings.HasPrefix(cleaned, "..") || filepath.IsAbs(cleaned) {
		return "", ErrInvalidPath
	}
	joined := filepath.Join(l.absBaseDir, cleaned)
	rel, err := filepath.Rel(l.absBaseDir, joined)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", ErrInvalidPath
	}
	return joined, nil
}

func (l *LocalStorage) Save(_ context.Context, relPath string, data []byte) (string, error) {
	absTarget, err := l.ResolveSafePath(relPath)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(filepath.Dir(absTarget), 0o755); err != nil {
		return "", fmt.Errorf("create parent dir: %w", err)
	}
	if err := os.WriteFile(absTarget, data, 0o644); err != nil {
		return "", fmt.Errorf("write file: %w", err)
	}
	return l.PublicURL(relPath), nil
}

func (l *LocalStorage) Delete(_ context.Context, relPath string) error {
	absTarget, err := l.ResolveSafePath(relPath)
	if err != nil {
		return err
	}
	if err := os.Remove(absTarget); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("remove file: %w", err)
	}
	return nil
}

func (l *LocalStorage) PublicURL(relPath string) string {
	cleaned := path.Clean("/" + strings.ReplaceAll(strings.TrimLeft(relPath, "/\\"), "\\", "/"))
	return "/uploads" + cleaned
}

func ValidateImageBytes(data []byte, maxBytes int) (string, error) {
	if len(data) == 0 {
		return "", ErrUnsupportedType
	}
	if maxBytes > 0 && len(data) > maxBytes {
		return "", ErrFileTooLarge
	}
	mimeType := http.DetectContentType(data)
	switch mimeType {
	case "image/png":
		return ".png", nil
	case "image/jpeg":
		return ".jpg", nil
	case "image/webp":
		return ".webp", nil
	default:
		return "", ErrUnsupportedType
	}
}
