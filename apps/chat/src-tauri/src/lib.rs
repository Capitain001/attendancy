//apps\chat\src-tauri\src\lib.rs
mod keepalive;
mod lan;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        // Service de premier plan Android qui garde le relais en vie (sans effet sur bureau)
        .plugin(keepalive::init())
        .manage(lan::LanState::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_host_start,
            lan::lan_host_stop,
            lan::lan_host_current,
            lan::lan_host_post,
            lan::lan_host_post_relayed,
            lan::lan_host_snapshot,
            lan::lan_host_peers,
            lan::lan_discover_start,
            lan::lan_discover_stop,
            lan::lan_keepalive_status,
            lan::lan_open_battery_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
