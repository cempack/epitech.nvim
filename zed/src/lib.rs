// The Epitech extension for Zed: runs the Epitech language server
// (vscode/server/server.js in cempack/epitech.nvim) on Zed's own Node. The
// server is downloaded from the repository's latest release
// (epitech-lsp.tar.gz) and kept in the extension's work directory; a
// `lsp.epitech.binary.path` setting runs another copy instead.
use std::fs;
use zed_extension_api::{self as zed, settings::LspSettings, LanguageServerId, Result};

const REPOSITORY: &str = "cempack/epitech.nvim";
const ASSET: &str = "epitech-lsp.tar.gz";
const SERVER: &str = "epitech-lsp/server/server.js";

struct Epitech {
    cached: Option<String>,
}

impl Epitech {
    // The server's script, relative to the work directory: downloaded once
    // per release, the previous copies removed. Offline, the newest copy on
    // disk keeps working.
    fn server_script(&mut self, id: &LanguageServerId) -> Result<String> {
        if let Some(path) = &self.cached {
            if fs::metadata(path).is_ok() {
                return Ok(path.clone());
            }
        }
        zed::set_language_server_installation_status(
            id,
            &zed::LanguageServerInstallationStatus::CheckingForUpdate,
        );
        let release = match zed::latest_github_release(
            REPOSITORY,
            zed::GithubReleaseOptions {
                require_assets: true,
                pre_release: false,
            },
        ) {
            Ok(release) => release,
            Err(error) => {
                return match newest_on_disk() {
                    Some(path) => {
                        self.cached = Some(path.clone());
                        Ok(path)
                    }
                    None => Err(format!("can't reach {REPOSITORY}'s releases: {error}")),
                };
            }
        };
        let Some(asset) = release.assets.iter().find(|asset| asset.name == ASSET) else {
            // A release without the server: keep the newest one on disk.
            return match newest_on_disk() {
                Some(path) => {
                    self.cached = Some(path.clone());
                    Ok(path)
                }
                None => Err(format!("{ASSET} isn't in {REPOSITORY}'s release {}", release.version)),
            };
        };
        let dir = format!("epitech-lsp-{}", release.version);
        let script = format!("{dir}/{SERVER}");
        if fs::metadata(&script).is_err() {
            zed::set_language_server_installation_status(
                id,
                &zed::LanguageServerInstallationStatus::Downloading,
            );
            zed::download_file(&asset.download_url, &dir, zed::DownloadedFileType::GzipTar)
                .map_err(|error| format!("downloading the Epitech language server: {error}"))?;
            if let Ok(entries) = fs::read_dir(".") {
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with("epitech-lsp-") && name != dir {
                        fs::remove_dir_all(entry.path()).ok();
                    }
                }
            }
        }
        zed::set_language_server_installation_status(
            id,
            &zed::LanguageServerInstallationStatus::None,
        );
        self.cached = Some(script.clone());
        Ok(script)
    }
}

fn newest_on_disk() -> Option<String> {
    let mut found: Vec<String> = fs::read_dir(".")
        .ok()?
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.starts_with("epitech-lsp-"))
        .filter(|name| fs::metadata(format!("{name}/{SERVER}")).is_ok())
        .collect();
    // By version, not by text: vscode-v0.1.9 is older than vscode-v0.1.16.
    found.sort_by_key(|name| version_key(name));
    found.pop().map(|dir| format!("{dir}/{SERVER}"))
}

fn version_key(name: &str) -> Vec<u64> {
    name.rsplit('v')
        .next()
        .unwrap_or("")
        .split('.')
        .map(|part| part.parse().unwrap_or(0))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::version_key;

    #[test]
    fn versions_sort_by_number() {
        let mut names = vec!["epitech-lsp-vscode-v0.1.16", "epitech-lsp-vscode-v0.1.9", "epitech-lsp-vscode-v0.2.0"];
        names.sort_by_key(|name| version_key(name));
        assert_eq!(names, ["epitech-lsp-vscode-v0.1.9", "epitech-lsp-vscode-v0.1.16", "epitech-lsp-vscode-v0.2.0"]);
    }
}

impl zed::Extension for Epitech {
    fn new() -> Self {
        Epitech { cached: None }
    }

    fn language_server_command(
        &mut self,
        id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let settings = LspSettings::for_worktree(id.as_ref(), worktree).ok();
        if let Some(binary) = settings.and_then(|settings| settings.binary) {
            if let Some(path) = binary.path {
                return Ok(zed::Command {
                    command: path,
                    args: binary.arguments.unwrap_or_else(|| vec!["--stdio".into()]),
                    env: binary.env.map(|env| env.into_iter().collect()).unwrap_or_default(),
                });
            }
        }
        let script = self.server_script(id)?;
        let work = std::env::current_dir()
            .map_err(|error| error.to_string())?
            .to_string_lossy()
            .to_string();
        Ok(zed::Command {
            command: zed::node_binary_path()?,
            args: vec![format!("{work}/{script}"), "--stdio".into()],
            env: worktree.shell_env(),
        })
    }

    // `lsp.epitech.settings` (the VS Code extension's settings, nested:
    // { "hints": { "magicNumbers": false } }) reach the server both ways.
    fn language_server_initialization_options(
        &mut self,
        id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<zed::serde_json::Value>> {
        Ok(LspSettings::for_worktree(id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.settings))
    }

    fn language_server_workspace_configuration(
        &mut self,
        id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<Option<zed::serde_json::Value>> {
        let settings = LspSettings::for_worktree(id.as_ref(), worktree)
            .ok()
            .and_then(|settings| settings.settings)
            .unwrap_or_else(|| zed::serde_json::json!({}));
        Ok(Some(zed::serde_json::json!({ "epitech": settings })))
    }
}

zed::register_extension!(Epitech);
