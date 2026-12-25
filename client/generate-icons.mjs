import sharp from "sharp";

const sizes = [192, 512];

for (const size of sizes) {
  await sharp("public/cricket-logo.png")
    .resize(size, size, {
      fit: "contain",
      background: "#ffffff",
    })
    .png()
    .toFile(`public/pwa-${size}x${size}.png`);

  console.log(`Generated ${size}x${size} icon`);
}

console.log("PWA icons generated successfully.");