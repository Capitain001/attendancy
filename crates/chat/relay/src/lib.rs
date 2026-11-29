//crates\chat\relay\src\lib.rs
pub mod addr;
pub mod backlog;
pub mod beacon;
pub mod host;
pub mod hub;
pub mod protocol;
pub mod rate;

pub use addr::{is_pairable, pick_addresses, AddrKind, Candidate, Iface};
pub use beacon::{
    beacon_targets, bind_listener, broadcast_of, decode, encode, run_announcer, run_listener, Beacon,
    DiscoveredRoom, NetIface, RoomTable, Target, ANNOUNCE_INTERVAL, BEACON_PORT, ROOM_TTL,
};
pub use host::{HostError, HostOptions, HostService, Running};
pub use hub::{start, HubConfig, HubHandle, StartError};
pub use protocol::{ClientFrame, Envelope, ServerFrame};
