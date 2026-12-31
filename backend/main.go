package main

import (
	"log"
	"os"
	"strings"

	dbxpluginsdk "github.com/sav7ng/dbx-plugin-zentao/backend/internal/dbxsdk"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/plugin"
)

// buildVersion is overridden at package time via -ldflags; must match manifest.json version.
var buildVersion = "0.1.10"

func main() {
	version := buildVersion
	if override := strings.TrimSpace(os.Getenv("DBX_PLUGIN_VERSION")); override != "" {
		version = override
	}
	server := dbxpluginsdk.NewServer(
		dbxpluginsdk.Metadata{
			ID:           plugin.PluginID,
			Version:      version,
			Capabilities: []string{"connections", "events"},
		},
		plugin.NewHandler(),
	)
	if err := server.Serve(); err != nil {
		// stdout is reserved strictly for JSON-RPC 2.0 frames.
		log.Printf("[%s] sidecar exited with error: %v", plugin.PluginID, err)
		os.Exit(1)
	}
}
