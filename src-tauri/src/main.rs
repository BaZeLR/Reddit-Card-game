#![windows_subsystem = "windows"]

use std::{
    fs,
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let game = app.path().resource_dir()?.join("game");
            let data = app.path().app_local_data_dir()?;
            fs::create_dir_all(&data)?;
            let media_key = option_env!("POKER_MEDIA_KEY");
            let mut server = Command::new(game.join("node.exe"))
                .arg(game.join("server/local.mjs"))
                .current_dir(data)
                .env("POKER_STANDALONE", "1")
                .env("POKER_PACKED", if media_key.is_some() { "1" } else { "0" })
                .env_remove("POKER_MEDIA_KEY")
                .env_remove("NODE_OPTIONS")
                .env_remove("NODE_PATH")
                .env_remove("POKER_LOG_FILE")
                .creation_flags(0x08000000) // CREATE_NO_WINDOW
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()?;

            // Only the share build supplies a key. Keep it out of files and command lines.
            let mut input = server.stdin.take().unwrap();
            if let Some(key) = media_key {
                writeln!(input, "{key}")?;
            }

            // local.ts prints the selected loopback port after it begins listening.
            let stdout = server.stdout.take().unwrap();
            let (tx, rx) = mpsc::channel();
            thread::spawn(move || {
                let mut lines = BufReader::new(stdout).lines();
                let _ = tx.send(lines.next());
                for line in lines.map_while(Result::ok) {
                    println!("{line}");
                }
            });
            let port = rx.recv_timeout(Duration::from_secs(20))?
                .ok_or("Poker server exited during startup")??
                .parse::<u16>()?;
            // The server shuts down on EOF, including if the window process crashes.
            app.manage(input);
            thread::spawn(move || server.wait());

            let url = tauri::Url::parse(&format!("http://127.0.0.1:{port}/"))?;
            let origin = url.origin();
            let handle = app.handle().clone();
            let main_origin = origin.clone();
            let quit = handle.clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title(concat!("Poker Lounge v", env!("CARGO_PKG_VERSION")))
                .inner_size(1280.0, 800.0)
                .center()
                .prevent_overflow()
                // Only this WebView has a Quit action. There is no HTTP shutdown route.
                .initialization_script("window.quitPokerLounge = () => location.assign('/__quit');")
                .on_navigation(move |next| {
                    if next.origin() != main_origin || next.path() != "/__quit" {
                        return true;
                    }
                    if next.query() != Some("both") && quit.get_webview_window("builder").is_some() {
                        if let Some(main) = quit.get_webview_window("main") {
                            let _ = main.eval(
                                "setTimeout(() => { if (confirm('Quit both windows? Unsaved changes in Character Builder will be lost.')) location.assign('/__quit?both'); }, 0)"
                            );
                        }
                    } else {
                        quit.exit(0);
                    }
                    false
                })
                .on_new_window(move |url, features| {
                    if url.origin() != origin || url.path() != "/builder/" {
                        return NewWindowResponse::Deny;
                    }
                    if let Some(builder) = handle.get_webview_window("builder") {
                        let _ = builder.unminimize();
                        let _ = builder.set_focus();
                        return NewWindowResponse::Deny;
                    }
                    // The builder must keep its server alive if the table closes first.
                    let builder = WebviewWindowBuilder::new(
                        &handle, "builder", WebviewUrl::External("about:blank".parse().unwrap()),
                    )
                    .window_features(features)
                    .title(concat!("Character Builder · Poker Lounge v", env!("CARGO_PKG_VERSION")))
                    .inner_size(1120.0, 800.0)
                    .prevent_overflow()
                    .build();
                    match builder {
                        Ok(window) => NewWindowResponse::Create { window },
                        Err(_) => NewWindowResponse::Deny,
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Could not start Poker Lounge");
}
