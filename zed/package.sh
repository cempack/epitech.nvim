#!/bin/sh
# Builds the extension as Zed installs it: dist/epitech/ with extension.toml
# (plus the [lib] entry Zed adds when it compiles one), extension.wasm,
# the snippets and the license, archived as dist/epitech-zed.tar.gz.
# Needs Rust with the wasm32-wasip2 target.
set -eu
cd "$(dirname "$0")"
cargo build --release --target wasm32-wasip2
api="$(sed -n 's/^zed_extension_api = "\(.*\)"$/\1/p' Cargo.toml)"
rm -rf dist
mkdir -p dist/epitech/snippets
cp target/wasm32-wasip2/release/epitech.wasm dist/epitech/extension.wasm
cp snippets/c.json dist/epitech/snippets/
cp LICENSE dist/epitech/
# CI passes the release's version (VERSION=0.1.42).
{ sed "s/^version = \".*\"$/version = \"${VERSION:-$(sed -n 's/^version = "\(.*\)"$/\1/p' extension.toml)}\"/" extension.toml; printf '\n[lib]\nkind = "Rust"\nversion = "%s"\n' "$api"; } > dist/epitech/extension.toml
cp epitech-zed dist/
tar -czf dist/epitech-zed.tar.gz -C dist epitech epitech-zed
echo "dist/epitech-zed.tar.gz is ready"
