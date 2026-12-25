package brand

import "testing"

func TestMusubiBrandConstants(t *testing.T) {
	if Name != "Musubi" {
		t.Fatalf("Name = %q, want Musubi", Name)
	}
	if Katakana != "ムスビ" {
		t.Fatalf("Katakana = %q, want ムスビ", Katakana)
	}
	if Tagline != "MESH NETWORK" {
		t.Fatalf("Tagline = %q, want MESH NETWORK", Tagline)
	}
	if DefaultManagementURL != "https://musubi.futago.dev" {
		t.Fatalf("DefaultManagementURL = %q, want https://musubi.futago.dev", DefaultManagementURL)
	}
}
