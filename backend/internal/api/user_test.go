package api

import "testing"

func TestValidateProfileUpdate(t *testing.T) {
	tests := []struct {
		name    string
		request UpdateMeRequest
		wantErr bool
	}{
		{
			name: "normalizes profile fields",
			request: UpdateMeRequest{
				DisplayName: stringPointer("  念念  "),
				Timezone:    stringPointer("Asia/Shanghai"),
				Locale:      stringPointer("EN"),
			},
		},
		{
			name:    "rejects invalid timezone",
			request: UpdateMeRequest{Timezone: stringPointer("Mars/Olympus")},
			wantErr: true,
		},
		{
			name:    "rejects unsupported locale",
			request: UpdateMeRequest{Locale: stringPointer("fr")},
			wantErr: true,
		},
		{
			name:    "rejects blank timezone",
			request: UpdateMeRequest{Timezone: stringPointer(" ")},
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := validateProfileUpdate(&tc.request)
			if (err != nil) != tc.wantErr {
				t.Fatalf("validateProfileUpdate() error = %v, wantErr %v", err, tc.wantErr)
			}
		})
	}
}

func TestValidateProfileUpdateNormalizesValues(t *testing.T) {
	request := UpdateMeRequest{
		DisplayName: stringPointer("  念念  "),
		Timezone:    stringPointer("Asia/Shanghai"),
		Locale:      stringPointer("EN"),
	}
	if err := validateProfileUpdate(&request); err != nil {
		t.Fatalf("validateProfileUpdate() error = %v", err)
	}
	if got, want := *request.DisplayName, "念念"; got != want {
		t.Fatalf("display_name = %q, want %q", got, want)
	}
	if got, want := *request.Locale, "en"; got != want {
		t.Fatalf("locale = %q, want %q", got, want)
	}
}

func stringPointer(value string) *string {
	return &value
}
