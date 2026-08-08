package api

import (
	"database/sql"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

const maxAssetBytes int64 = 15 << 20

type assetResponse struct {
	ID  string `json:"id"`
	URL string `json:"url"`
}

type storedAsset struct {
	Filename    string `db:"filename"`
	ContentType string `db:"content_type"`
	Data        []byte `db:"data"`
}

type nodeAssetMetadata struct {
	ID          uuid.UUID `db:"id" json:"id"`
	Filename    string    `db:"filename" json:"filename"`
	ContentType string    `db:"content_type" json:"content_type"`
	ByteSize    int64     `db:"byte_size" json:"byte_size"`
	URL         string    `json:"url"`
}

func (s *Server) handleUploadAsset(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	file, err := c.FormFile("file")
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "file is required")
	}
	if file.Size <= 0 {
		return echo.NewHTTPError(http.StatusBadRequest, "file must not be empty")
	}
	if file.Size > maxAssetBytes {
		return echo.NewHTTPError(http.StatusRequestEntityTooLarge, "file exceeds 15 MiB limit")
	}

	source, err := file.Open()
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "unable to read uploaded file")
	}
	defer source.Close()

	data, err := io.ReadAll(io.LimitReader(source, maxAssetBytes+1))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "unable to read uploaded file")
	}
	if int64(len(data)) > maxAssetBytes {
		return echo.NewHTTPError(http.StatusRequestEntityTooLarge, "file exceeds 15 MiB limit")
	}

	contentType := supportedAssetContentType(file.Header.Get(echo.HeaderContentType), data)
	if contentType == "" {
		return echo.NewHTTPError(http.StatusUnsupportedMediaType, "unsupported file type")
	}

	asset, err := s.persistAsset(userID, file.Filename, contentType, data)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, asset)
}

func (s *Server) persistAsset(userID uuid.UUID, filename, contentType string, data []byte) (assetResponse, error) {
	var assetID uuid.UUID
	if err := s.store.DB.QueryRow(`
		INSERT INTO assets (user_id, filename, content_type, byte_size, data)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id
	`, userID, filename, contentType, len(data), data).Scan(&assetID); err != nil {
		return assetResponse{}, err
	}
	return assetResponse{
		ID:  assetID.String(),
		URL: "assets/" + assetID.String(),
	}, nil
}

func (s *Server) linkAssetToNode(userID, nodeID, assetID uuid.UUID, role string) error {
	result, err := s.store.DB.Exec(`
		INSERT INTO node_assets (node_id, asset_id, role)
		SELECT $1, $2, $3
		WHERE EXISTS (SELECT 1 FROM life_nodes WHERE id = $1 AND user_id = $4)
		  AND EXISTS (SELECT 1 FROM assets WHERE id = $2 AND user_id = $4)
		ON CONFLICT (node_id, asset_id) DO NOTHING
	`, nodeID, assetID, role, userID)
	if err != nil {
		return err
	}
	if created, err := result.RowsAffected(); err != nil {
		return err
	} else if created == 0 {
		return sql.ErrNoRows
	}
	return nil
}

func (s *Server) persistAndLinkAsset(userID, nodeID uuid.UUID, filename, declaredContentType, role string, data []byte) (assetResponse, error) {
	contentType := supportedAssetContentType(declaredContentType, data)
	if contentType == "" {
		return assetResponse{}, echo.NewHTTPError(http.StatusUnsupportedMediaType, "unsupported file type")
	}
	asset, err := s.persistAsset(userID, filename, contentType, data)
	if err != nil {
		return assetResponse{}, err
	}
	assetID, err := uuid.Parse(asset.ID)
	if err != nil {
		return assetResponse{}, err
	}
	if err := s.linkAssetToNode(userID, nodeID, assetID, role); err != nil {
		return assetResponse{}, err
	}
	return asset, nil
}

func (s *Server) handleGetAsset(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	assetID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid asset id")
	}

	var asset storedAsset
	if err := s.store.DB.Get(&asset, `
		SELECT filename, content_type, data
		FROM assets
		WHERE id = $1 AND user_id = $2
	`, assetID, userID); err != nil {
		if err == sql.ErrNoRows {
			return echo.NewHTTPError(http.StatusNotFound, "asset not found")
		}
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	c.Response().Header().Set(echo.HeaderCacheControl, "private, max-age=300")
	c.Response().Header().Set("X-Content-Type-Options", "nosniff")
	if disposition := mime.FormatMediaType("inline", map[string]string{"filename": asset.Filename}); disposition != "" {
		c.Response().Header().Set(echo.HeaderContentDisposition, disposition)
	}
	return c.Blob(http.StatusOK, asset.ContentType, asset.Data)
}

func (s *Server) handleListNodeAssets(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	nodeID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid node id")
	}

	assets := make([]nodeAssetMetadata, 0)
	if err := s.store.DB.Select(&assets, `
		SELECT a.id, a.filename, a.content_type, a.byte_size
		FROM node_assets na
		JOIN assets a ON a.id = na.asset_id
		JOIN life_nodes n ON n.id = na.node_id
		WHERE na.node_id = $1 AND n.user_id = $2 AND a.user_id = $2
		ORDER BY na.created_at ASC
	`, nodeID, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	for index := range assets {
		assets[index].URL = "assets/" + assets[index].ID.String()
	}
	return c.JSON(http.StatusOK, assets)
}

func supportedAssetContentType(declared string, data []byte) string {
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(declared, ";")[0]))
	if isSupportedAssetContentType(contentType) {
		return contentType
	}
	if strings.HasPrefix(contentType, "image/") || strings.HasPrefix(contentType, "text/") {
		return ""
	}

	contentType = strings.ToLower(strings.TrimSpace(strings.Split(http.DetectContentType(data), ";")[0]))
	if isSupportedAssetContentType(contentType) {
		return contentType
	}
	return ""
}

func isSupportedAssetContentType(contentType string) bool {
	switch contentType {
	case "application/pdf",
		"image/gif",
		"image/heic",
		"image/heif",
		"image/jpeg",
		"image/png",
		"image/webp",
		"text/markdown",
		"text/plain":
		return true
	default:
		return false
	}
}
