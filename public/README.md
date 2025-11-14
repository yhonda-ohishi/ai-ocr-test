# Public Assets

This directory contains static assets for the PWA.

## Required Icons

Please add the following icon files to this directory:

- `icon-72x72.png` (72x72 pixels)
- `icon-96x96.png` (96x96 pixels)
- `icon-128x128.png` (128x128 pixels)
- `icon-144x144.png` (144x144 pixels)
- `icon-152x152.png` (152x152 pixels)
- `icon-192x192.png` (192x192 pixels)
- `icon-384x384.png` (384x384 pixels)
- `icon-512x512.png` (512x512 pixels)
- `badge-72x72.png` (72x72 pixels, for notification badge)

## Quick Icon Generation

You can use an online tool or ImageMagick to generate icons from a base image:

```bash
# Example using ImageMagick
convert base-icon.png -resize 192x192 icon-192x192.png
convert base-icon.png -resize 512x512 icon-512x512.png
# ... repeat for other sizes
```

Or use online tools like:
- https://realfavicongenerator.net/
- https://www.favicon-generator.org/
