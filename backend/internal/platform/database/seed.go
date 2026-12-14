package database

import "embed"

//go:embed seeddata/*.json
var SeedDataFS embed.FS
