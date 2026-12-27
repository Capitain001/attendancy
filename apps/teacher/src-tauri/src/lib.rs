#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Notifications FCM : le plugin n'est compilé que pour Android
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_notifications::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Teacher");
}
