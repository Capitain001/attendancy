
PS C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy> cargo tree -i syn
error: specification `syn` is ambiguous     
help: re-run this command with one of the following specifications  syn@1.0.109
  syn@2.0.119
  syn@3.0.3
PS C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy>            cargo tree -i syn@3.0.3
syn v3.0.3
├── cssparser-macros v0.7.1 (proc-macro)
│   └── cssparser v0.37.0
│       ├── dom_query v0.28.0
│       │   └── tauri-utils v2.10.4
│       │       ├── tauri-build v2.7.6      
│       │       │   [build-dependencies]    
│       │       │   ├── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│       │       │   ├── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)
│       │       │   └── attendancy-teacher v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\teacher\src-tauri)
│       │       ├── tauri-codegen v2.7.6    
│       │       │   └── tauri-macros v2.7.6 
(proc-macro)
│       │       │       └── tauri v2.12.7   
│       │       │           ├── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│       │       │           ├── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)       
│       │       │           ├── attendancy-teacher v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\teacher\src-tauri)       
│       │       │           ├── tauri-plugin-opener v2.5.4
│       │       │           │   └── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)   
│       │       │           └── tauri-plugin-websocket v2.5.0
│       │       │               └── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│       │       ├── tauri-macros v2.7.6 (proc-macro) (*)
│       │       └── tauri-plugin v2.7.4     
│       │           [build-dependencies]    
│       │           ├── tauri-plugin-opener 
v2.5.4 (*)
│       │           └── tauri-plugin-websocket v2.5.0 (*)
│       │       [build-dependencies]
│       │       └── tauri v2.12.7 (*)       
│       └── selectors v0.38.0
│           └── dom_query v0.28.0 (*)
├── displaydoc v0.2.7 (proc-macro)
│   ├── icu_collections v2.2.0
│   │   ├── icu_normalizer v2.2.0
│   │   │   └── idna_adapter v1.2.2
│   │   │       └── idna v1.1.0
│   │   │           └── url v2.5.8
│   │   │               ├── schemars v0.8.22│   │   │               │   ├── tauri-build 
v2.7.6 (*)
│   │   │               │   ├── tauri-plugin v2.7.4 (*)
│   │   │               │   └── tauri-utils 
v2.10.4 (*)
│   │   │               │   [build-dependencies]
│   │   │               │   └── tauri-plugin-opener v2.5.4 (*)
│   │   │               ├── tao v0.37.3     
│   │   │               │   └── tauri-runtime-wry v2.12.5
│   │   │               │       └── tauri v2.12.7 (*)
│   │   │               ├── tauri v2.12.7 (*)
│   │   │               ├── tauri-codegen v2.7.6 (*)
│   │   │               ├── tauri-runtime v2.12.4
│   │   │               │   ├── tauri v2.12.7 (*)
│   │   │               │   └── tauri-runtime-wry v2.12.5 (*)
│   │   │               ├── tauri-runtime-wry v2.12.5 (*)
│   │   │               ├── tauri-utils v2.10.4 (*)
│   │   │               ├── tauri-utils v2.10.4
│   │   │               │   ├── tauri v2.12.7 (*)
│   │   │               │   ├── tauri-runtime v2.12.4 (*)
│   │   │               │   └── tauri-runtime-wry v2.12.5 (*)
│   │   │               └── urlpattern v0.6.0
│   │   │                   ├── tauri-utils 
v2.10.4 (*)
│   │   │                   └── tauri-utils 
v2.10.4 (*)
│   │   └── icu_properties v2.2.0
│   │       ├── idna_adapter v1.2.2 (*)     
│   │       └── urlpattern v0.6.0 (*)       
│   ├── icu_locale_core v2.2.0
│   │   ├── icu_properties v2.2.0 (*)       
│   │   └── icu_provider v2.2.0
│   │       ├── icu_normalizer v2.2.0 (*)   
│   │       └── icu_properties v2.2.0 (*)   
│   ├── icu_provider v2.2.0 (*)
│   ├── tinystr v0.8.3
│   │   └── icu_locale_core v2.2.0 (*)      
│   └── zerotrie v0.2.4
│       ├── icu_properties v2.2.0 (*)       
│       └── icu_provider v2.2.0 (*)
├── serde_derive v1.0.229 (proc-macro)      
│   ├── serde v1.0.229
│   │   ├── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│   │   ├── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)
│   │   ├── chat-relay v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\crates\chat\relay)
│   │   │   └── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│   │   ├── dpi v0.1.2
│   │   │   ├── muda v0.20.0
│   │   │   │   ├── tauri v2.12.7 (*)       
│   │   │   │   └── tray-icon v0.25.1       
│   │   │   │       └── tauri v2.12.7 (*)   
│   │   │   ├── tao v0.37.3 (*)
│   │   │   ├── tauri-runtime v2.12.4 (*)   
│   │   │   └── wry v0.57.4
│   │   │       └── tauri-runtime-wry v2.12.5 (*)
│   │   ├── keyboard-types v0.8.3
│   │   │   └── muda v0.20.0 (*)
│   │   ├── muda v0.20.0 (*)
│   │   ├── serialize-to-javascript v0.1.2  
│   │   │   └── tauri v2.12.7 (*)
│   │   ├── tauri v2.12.7 (*)
│   │   ├── tauri-plugin-opener v2.5.4 (*)  
│   │   ├── tauri-plugin-websocket v2.5.0 (*)
│   │   ├── tauri-runtime v2.12.4 (*)       
│   │   ├── tauri-utils v2.10.4 (*)
│   │   └── tray-icon v0.25.1 (*)
│   ├── serde v1.0.229
│   │   ├── cargo-platform v0.1.9
│   │   │   └── cargo_metadata v0.19.2      
│   │   │       └── tauri-utils v2.10.4 (*) 
│   │   ├── cargo_metadata v0.19.2 (*)      
│   │   ├── cargo_toml v1.0.1
│   │   │   └── tauri-build v2.7.6 (*)      
│   │   ├── indexmap v1.9.3
│   │   │   └── schemars v0.8.22 (*)        
│   │   ├── json-patch v4.2.0
│   │   │   ├── tauri-build v2.7.6 (*)      
│   │   │   ├── tauri-codegen v2.7.6 (*)    
│   │   │   ├── tauri-utils v2.10.4 (*)     
│   │   │   └── tauri-utils v2.10.4 (*)     
│   │   ├── jsonptr v0.7.1
│   │   │   └── json-patch v4.2.0 (*)       
│   │   ├── plist v1.10.0
│   │   │   ├── tauri-utils v2.10.4 (*)     
│   │   │   └── tauri-utils v2.10.4 (*)
│   │   ├── schemars v0.8.22 (*)
│   │   ├── tauri-build v2.7.6 (*)
│   │   ├── tauri-codegen v2.7.6 (*)        
│   │   ├── tauri-plugin v2.7.4 (*)
│   │   ├── tauri-utils v2.10.4 (*)
│   │   ├── url v2.5.8 (*)
│   │   └── urlpattern v0.6.0 (*)
│   │   [build-dependencies]
│   │   └── tauri-plugin-opener v2.5.4 (*)  
│   └── url v2.5.8 (*)
├── serde_repr v0.1.21 (proc-macro)
│   └── tauri v2.12.7 (*)
├── thiserror-impl v2.0.19 (proc-macro)     
│   └── thiserror v2.0.19
│       ├── cargo_metadata v0.19.2 (*)      
│       ├── json-patch v4.2.0 (*)
│       ├── muda v0.20.0 (*)
│       ├── tauri v2.12.7 (*)
│       ├── tauri-codegen v2.7.6 (*)        
│       ├── tauri-plugin-opener v2.5.4 (*)  
│       ├── tauri-plugin-websocket v2.5.0 (*)
│       ├── tauri-runtime v2.12.4 (*)
│       ├── tauri-utils v2.10.4 (*)
│       ├── tauri-utils v2.10.4 (*)
│       ├── tray-icon v0.25.1 (*)
│       ├── tungstenite v0.29.0
│       │   └── tokio-tungstenite v0.29.0   
│       │       └── tauri-plugin-websocket v2.5.0 (*)
│       └── wry v0.57.4 (*)
│       [build-dependencies]
│       └── webview2-com-sys v0.39.1        
│           └── webview2-com v0.39.1        
│               ├── tauri v2.12.7 (*)       
│               ├── tauri-runtime v2.12.4 (*│               ├── tauri-runtime-wry v2.12.5 (*)
│               └── wry v0.57.4 (*)
└── tokio-macros v2.7.2 (proc-macro)        
    └── tokio v1.53.1
        ├── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
        ├── chat-relay v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\crates\chat\relay) (*)
        ├── tauri v2.12.7 (*)
        ├── tauri-plugin-websocket v2.5.0 (*)
        ├── tokio-rustls v0.26.6
        │   └── tokio-tungstenite v0.29.0 (*)
        ├── tokio-tungstenite v0.24.0       
        │   └── chat-relay v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\crates\chat\relay) (*)
        └── tokio-tungstenite v0.29.0 (*)   
PS C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy> cargo tree -i syn@2.0.119
syn v2.0.119
├── darling_core v0.23.0
│   ├── darling v0.23.0
│   │   └── serde_with_macros v3.21.0 (proc-macro)
│   │       └── serde_with v3.21.0
│   │           ├── tauri-utils v2.10.4     
│   │           │   ├── tauri-build v2.7.6  
│   │           │   │   [build-dependencies]│   │           │   │   ├── attendancy-chat 
v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│   │           │   │   ├── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)
│   │           │   │   └── attendancy-teacher v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\teacher\src-tauri)
│   │           │   ├── tauri-codegen v2.7.6│   │           │   │   └── tauri-macros v2.7.6 (proc-macro)
│   │           │   │       └── tauri v2.12.7
│   │           │   │           ├── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│   │           │   │           ├── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)   
│   │           │   │           ├── attendancy-teacher v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\teacher\src-tauri)   
│   │           │   │           ├── tauri-plugin-opener v2.5.4
│   │           │   │           │   └── attendancy-desktop v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\desktop\src-tauri)
│   │           │   │           └── tauri-plugin-websocket v2.5.0
│   │           │   │               └── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)     
│   │           │   ├── tauri-macros v2.7.6 
(proc-macro) (*)
│   │           │   └── tauri-plugin v2.7.4
│   │           │       [build-dependencies]│   │           │       ├── tauri-plugin-opener v2.5.4 (*)
│   │           │       └── tauri-plugin-websocket v2.5.0 (*)
│   │           │   [build-dependencies]    
│   │           │   └── tauri v2.12.7 (*)   
│   │           └── tauri-utils v2.10.4     
│   │               ├── tauri v2.12.7 (*)   
│   │               ├── tauri-runtime v2.12.4
│   │               │   ├── tauri v2.12.7 (*)
│   │               │   └── tauri-runtime-wry v2.12.5
│   │               │       └── tauri v2.12.7 (*)
│   │               └── tauri-runtime-wry v2.12.5 (*)
│   └── darling_macro v0.23.0 (proc-macro)  
│       └── darling v0.23.0 (*)
├── darling_macro v0.23.0 (proc-macro) (*)  
├── derive_more-impl v2.1.1 (proc-macro)    
│   └── derive_more v2.1.1
│       └── selectors v0.38.0
│           └── dom_query v0.28.0
│               └── tauri-utils v2.10.4 (*) 
├── futures-macro v0.3.33 (proc-macro)      
│   └── futures-util v0.3.33
│       ├── chat-relay v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\crates\chat\relay)
│       │   └── attendancy-chat v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri)
│       ├── tauri-plugin-websocket v2.5.0 (*)
│       ├── tokio-tungstenite v0.24.0       
│       │   └── chat-relay v0.1.0 (C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\crates\chat\relay) (*)
│       └── tokio-tungstenite v0.29.0       
│           └── tauri-plugin-websocket v2.5.0 (*)
├── phf_macros v0.13.1 (proc-macro)
│   └── phf v0.13.1
│       ├── cssparser v0.37.0
│       │   ├── dom_query v0.28.0 (*)       
│       │   └── selectors v0.38.0 (*)       
│       ├── selectors v0.38.0 (*)
│       ├── tauri-utils v2.10.4 (*)
│       ├── tauri-utils v2.10.4 (*)
│       └── web_atoms v0.2.5
│           └── markup5ever v0.39.0
│               └── html5ever v0.39.0       
│                   └── dom_query v0.28.0 (*)
├── schemars_derive v0.8.22 (proc-macro)    
│   └── schemars v0.8.22
│       ├── tauri-build v2.7.6 (*)
│       ├── tauri-plugin v2.7.4 (*)
│       └── tauri-utils v2.10.4 (*)
│       [build-dependencies]
│       └── tauri-plugin-opener v2.5.4 (*)  
├── serde_derive_internals v0.29.1
│   └── schemars_derive v0.8.22 (proc-macro) (*)
├── serde_with_macros v3.21.0 (proc-macro) (*)
├── serialize-to-javascript-impl v0.1.2 (proc-macro)
│   └── serialize-to-javascript v0.1.2      
│       └── tauri v2.12.7 (*)
├── synstructure v0.13.2
│   ├── yoke-derive v0.8.2 (proc-macro)     
│   │   └── yoke v0.8.3
│   │       ├── icu_collections v2.2.0      
│   │       │   ├── icu_normalizer v2.2.0   
│   │       │   │   └── idna_adapter v1.2.2 
│   │       │   │       └── idna v1.1.0     
│   │       │   │           └── url v2.5.8  
│   │       │   │               ├── schemars v0.8.22 (*)
│   │       │   │               ├── tao v0.37.3
│   │       │   │               │   └── tauri-runtime-wry v2.12.5 (*)
│   │       │   │               ├── tauri v2.12.7 (*)
│   │       │   │               ├── tauri-codegen v2.7.6 (*)
│   │       │   │               ├── tauri-runtime v2.12.4 (*)
│   │       │   │               ├── tauri-runtime-wry v2.12.5 (*)
│   │       │   │               ├── tauri-utils v2.10.4 (*)
│   │       │   │               ├── tauri-utils v2.10.4 (*)
│   │       │   │               └── urlpattern v0.6.0
│   │       │   │                   ├── tauri-utils v2.10.4 (*)
│   │       │   │                   └── tauri-utils v2.10.4 (*)
│   │       │   └── icu_properties v2.2.0   
│   │       │       ├── idna_adapter v1.2.2 
(*)
│   │       │       └── urlpattern v0.6.0 (*)
│   │       ├── icu_provider v2.2.0
│   │       │   ├── icu_normalizer v2.2.0 (*)
│   │       │   └── icu_properties v2.2.0 (*)
│   │       ├── zerotrie v0.2.4
│   │       │   ├── icu_properties v2.2.0 (*)
│   │       │   └── icu_provider v2.2.0 (*) 
│   │       └── zerovec v0.11.6
│   │           ├── icu_collections v2.2.0 (*)
│   │           ├── icu_locale_core v2.2.0  
│   │           │   ├── icu_properties v2.2.0 (*)
│   │           │   └── icu_provider v2.2.0 
(*)
│   │           ├── icu_normalizer v2.2.0 (*)
│   │           ├── icu_properties v2.2.0 (*)
│   │           ├── icu_provider v2.2.0 (*) 
│   │           ├── potential_utf v0.1.5    
│   │           │   └── icu_collections v2.2.0 (*)
│   │           └── tinystr v0.8.3
│   │               └── icu_locale_core v2.2.0 (*)
│   └── zerofrom-derive v0.1.7 (proc-macro) 
│       └── zerofrom v0.1.8
│           ├── icu_collections v2.2.0 (*)  
│           ├── icu_provider v2.2.0 (*)     
│           ├── yoke v0.8.3 (*)
│           ├── zerotrie v0.2.4 (*)
│           └── zerovec v0.11.6 (*)
├── tauri-codegen v2.7.6 (*)
├── tauri-macros v2.7.6 (proc-macro) (*)    
├── thiserror-impl v1.0.69 (proc-macro)     
│   └── thiserror v1.0.69
│       └── tungstenite v0.24.0
│           └── tokio-tungstenite v0.24.0 (*)
├── webview2-com-macros v0.8.1 (proc-macro) 
│   └── webview2-com v0.39.1
│       ├── tauri v2.12.7 (*)
│       ├── tauri-runtime v2.12.4 (*)       
│       ├── tauri-runtime-wry v2.12.5 (*)   
│       └── wry v0.57.4
│           └── tauri-runtime-wry v2.12.5 (*)
├── windows-implement v0.60.2 (proc-macro)  
│   ├── windows-core v0.61.2
│   │   ├── windows v0.61.3
│   │   │   └── tauri-plugin-opener v2.5.4 (*)
│   │   ├── windows-collections v0.2.0      
│   │   │   └── windows v0.61.3 (*)
│   │   ├── windows-future v0.2.1
│   │   │   └── windows v0.61.3 (*)
│   │   └── windows-numerics v0.2.0
│   │       └── windows v0.61.3 (*)
│   └── windows-core v0.62.2
│       ├── tao v0.37.3 (*)
│       ├── webview2-com v0.39.1 (*)        
│       ├── webview2-com-sys v0.39.1        
│       │   └── webview2-com v0.39.1 (*)    
│       │   ├── tao v0.37.3 (*)
│       │   ├── tauri v2.12.7 (*)
│       │   ├── tauri-runtime v2.12.4 (*)   
│       │   ├── tauri-runtime-wry v2.12.5 (*)
│       │   ├── webview2-com v0.39.1 (*)    
│       │   ├── webview2-com-sys v0.39.1 (*)│       │   └── wry v0.57.4 (*)
│       ├── windows-collections v0.3.2      
│       │   └── windows v0.62.2 (*)
│       ├── windows-future v0.3.2
│       │   └── windows v0.62.2 (*)
│       ├── windows-numerics v0.3.1
│       │   └── windows v0.62.2 (*)
│       └── wry v0.57.4 (*)
├── windows-interface v0.59.3 (proc-macro)  
│   ├── windows-core v0.61.2 (*)
│   └── windows-core v0.62.2 (*)
├── yoke-derive v0.8.2 (proc-macro) (*)     
├── zerofrom-derive v0.1.7 (proc-macro) (*) 
└── zerovec-derive v0.11.3 (proc-macro)     
    └── zerovec v0.11.6 (*)
PS C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy> cargo tree -i syn@1.0.109
warning: nothing to print.

To find dependencies that require specific target platforms, try to use option `--target all` first, and then narrow your search scope accordingly.
PS C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy>