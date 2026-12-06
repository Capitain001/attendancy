// Couche d'adaptation par appareil : tout ce qui diffère entre bureau, Android et iOS vit ici.
// Le moteur (chat-relay, lan.rs) n'a aucun `cfg(target_os)` : il interroge cette couche.
//   - capabilities : ce que la plateforme sait faire (lu par l'interface, jamais deviné côté TS)
//   - keepalive    : maintien en vie du relais (service de premier plan Android, sans effet ailleurs)
//   - local_network : état de l'autorisation « réseau local » (iOS ; sans objet ailleurs)
pub mod capabilities;
pub mod keepalive;
pub mod local_network;
