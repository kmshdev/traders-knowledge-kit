import { resolve } from "node:path";
import { defineConfig } from "@rspack/cli";

const root = import.meta.dirname;
const MAX_BROWSER_ASSET_BYTES = 230 * 1024;
const developmentSourceMaps = process.env["VISUAL_LAB_SOURCE_MAPS"] === "1";

export default defineConfig({
  mode: "production",
  target: ["web", "es2020"],
  entry: resolve(root, "src/visual-lab.ts"),
  output: {
    path: resolve(root, "dist/public"),
    filename: "visual-lab.js",
    clean: true,
  },
  devtool: developmentSourceMaps ? "source-map" : false,
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        include: resolve(root, "src"),
        loader: "builtin:swc-loader",
        options: {
          jsc: {
            parser: { syntax: "typescript" },
          },
        },
      },
    ],
  },
  resolve: {
    extensions: [".ts", ".js"],
    extensionAlias: {
      ".js": [".ts", ".js"],
    },
  },
  optimization: {
    minimize: true,
  },
  performance: {
    hints: "error",
    maxAssetSize: MAX_BROWSER_ASSET_BYTES,
    maxEntrypointSize: MAX_BROWSER_ASSET_BYTES,
    // Development maps are opt-in evidence and are never release assets.
    assetFilter: (filename) => !filename.endsWith(".map"),
  },
});
