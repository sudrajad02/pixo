package storage

import "context"

// StorageProvider abstracts file persistence so LocalStorage can be swapped for S3/R2
// without altering business logic.
type StorageProvider interface {
	Save(ctx context.Context, relPath string, data []byte) (publicURL string, err error)
	Delete(ctx context.Context, relPath string) error
	PublicURL(relPath string) string
	BaseDir() string
	ResolveSafePath(relPath string) (absPath string, err error)
}
