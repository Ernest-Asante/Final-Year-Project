# TrustLens Architecture

TrustLens uses a mobile-first architecture. The Expo app coordinates authentication and community reporting, while FastAPI handles link analysis and OTP operations. Supabase stores community data, and a custom Android module provides optional device-level call and SMS protection.

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph Client["Mobile Client"]
        App["React Native and Expo App"]
        Cache["AsyncStorage Cache"]
        Native["Android Native Module"]
    end
    subgraph Services["Backend Services"]
        FastAPI["FastAPI AI and Auth"]
        Node["Express OTP Fallback"]
    end
    subgraph Data["Community Data"]
        Supabase[("Supabase Reports and Users")]
        Storage[("Supabase Evidence Storage")]
        Profiles[("Fraud Profile Aggregates")]
    end
    subgraph External["External Services"]
        Arkesel["Arkesel SMS OTP"]
        Firecrawl["Firecrawl"]
        WebRisk["Google Web Risk"]
        Gemma["Hugging Face Gemma"]
        GooglePlaces["Google Places"]
    end

    App -->|"OTP and link requests"| FastAPI
    App -->|"profiles and reports"| Supabase
    App -->|"evidence upload"| Storage
    App -->|"place lookup"| GooglePlaces
    App -->|"cached startup data"| Cache
    App -->|"reputation sync"| Native
    FastAPI -->|"OTP send and verify"| Arkesel
    FastAPI -->|"page extraction"| Firecrawl
    FastAPI -->|"URL reputation lookup"| WebRisk
    FastAPI -->|"optional page review"| Gemma
    Supabase -->|"realtime reports"| App
    Supabase -->|"profile trigger output"| Profiles
    Profiles -->|"aggregate fraud records"| App
    App -.->|"fallback authentication"| Node
    Node -->|"OTP send and verify"| Arkesel
```

### Technology Stack

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| Mobile UI | React, React Native, Expo | React 19.2.3, React Native 0.86.3, Expo 57 | Cross-platform app and navigation |
| Mobile storage | AsyncStorage | 2.2.0 | Device session and report caches |
| Native Android | Kotlin Expo module | Android | Call screening, SMS sender checks, notifications |
| Community data | Supabase | supabase-js 2.110.2 | Profiles, reports, realtime updates, evidence storage |
| Primary backend | FastAPI, Uvicorn, Pydantic | FastAPI 0.115+ | Link analysis and OTP API |
| AI runtime | Transformers, PyTorch | Transformers 5.16+, PyTorch 2.5+ | Optional Gemma page review |
| Page extraction | Firecrawl, Beautiful Soup, pypdf, python-docx | See `ai/requirements.txt` | HTML and document extraction |
| Legacy backend | Node.js, Express | Express 5.1 | OTP fallback service |

### Data Storage and External Services

Supabase is the source of truth for profiles, community reports, evidence metadata, and aggregate fraud profiles. The mobile client caches sessions and report snapshots in AsyncStorage. Android maintains a separate local reputation cache for device-level checks. Arkesel sends OTPs, Firecrawl extracts web pages, Google Web Risk checks URL reputation, Google Places provides location lookup, and Gemma optionally reviews ambiguous page content.

### Key Architectural Decisions

- Community data is persisted in Supabase and mirrored locally for startup and offline fallback.
- Link assessment combines reputation checks, deterministic indicators, page extraction, and optional model review.
- Android protection uses a local reputation snapshot rather than storing SMS message bodies.
- FastAPI is the primary backend; Express remains a legacy OTP fallback.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph Presentation["Presentation"]
        cApp["App Shell"]
        cAuth["Authentication Screens"]
        cLookup["Lookup Screens"]
        cReports["Report Screens"]
        cLink["Link Check Screen"]
        cProfile["Profile and Dashboard"]
    end
    subgraph FrontendServices["Frontend Services"]
        cPhone["Phone OTP API"]
        cReportRepo["Report Repository"]
        cLocalStore["Local Store"]
        cLinkApi["Link Check API"]
        cNative["Native Security Bridge"]
        cLocation["Location Services"]
    end
    subgraph BackendServices["Backend Services"]
        cFastAPI["FastAPI Routes"]
        cScanner["Link Scanner"]
        cSignals["Deterministic Signals"]
        cCrawler["Crawler and Documents"]
        cGemma["Gemma Review"]
        cOtp["OTP Operations"]
    end
    subgraph DataServices["Data and Infrastructure"]
        cSupabase["Supabase Tables"]
        cTriggers["Profile Triggers"]
        cRoom["Native Reputation Store"]
        cAsync["AsyncStorage"]
    end

    cApp --> cAuth
    cApp --> cLookup
    cApp --> cReports
    cApp --> cProfile
    cApp --> cLink
    cAuth -->|"send and verify OTP"| cPhone
    cLookup -->|"search identities"| cReportRepo
    cReports -->|"create report"| cReportRepo
    cLink -->|"submit URL"| cLinkApi
    cProfile -->|"configure protection"| cNative
    cProfile -->|"device context"| cLocation
    cPhone -->|"HTTP"| cFastAPI
    cLinkApi -->|"HTTP"| cFastAPI
    cFastAPI --> cScanner
    cFastAPI --> cOtp
    cScanner --> cSignals
    cScanner --> cCrawler
    cScanner --> cGemma
    cReportRepo -->|"CRUD and realtime"| cSupabase
    cSupabase -->|"report changes"| cTriggers
    cTriggers -->|"aggregate fraud profiles"| cSupabase
    cReportRepo -->|"cache snapshot"| cAsync
    cLocalStore -->|"restore local state"| cApp
    cSupabase -->|"reputation records"| cNative
    cNative -->|"call and SMS lookups"| cRoom
```

### Component Inventory

| Component | Layer | Type | Responsibility |
|---|---|---|---|
| App Shell | Presentation | React component | Restores state and coordinates global app services |
| Authentication Screens | Presentation | React Native screens | Phone registration, sign-in, OTP, and API URL configuration |
| Lookup Screens | Presentation | React Native screens | Search community reports for phone, SMS, and social identities |
| Report Screens | Presentation | React Native screens | Collect report details, location context, and evidence |
| Link Check Screen | Presentation | React Native screen | Scan, preview, and open submitted links |
| Profile and Dashboard | Presentation | React Native screens | Show report trends and configure protection |
| Phone OTP API | Frontend services | HTTP client | Requests and verifies phone OTPs |
| Report Repository | Frontend services | Supabase client | Reads, searches, and creates community reports |
| Local Store | Frontend services | AsyncStorage client | Persists sessions and cached reports |
| Link Check API | Frontend services | HTTP client | Sends URLs to FastAPI |
| Native Security Bridge | Frontend services | Expo module bridge | Handles permissions and reputation synchronization |
| Location Services | Frontend services | Device service | Gets location context for nearby threat notifications |
| FastAPI Routes | Backend services | API routes | Exposes health, link analysis, and authentication endpoints |
| Link Scanner | Backend services | Application service | Combines URL, reputation, page, and risk analysis |
| Deterministic Signals | Backend services | Rule engine | Scores suspicious URL and page-content patterns |
| Crawler and Documents | Backend services | Extraction service | Extracts HTML, PDF, and DOCX content |
| Gemma Review | Backend services | AI service | Reviews selected ambiguous page content |
| OTP Operations | Backend services | Integration service | Sends and verifies SMS codes through Arkesel |
| Supabase Tables | Data and infrastructure | PostgreSQL | Stores profiles and community reports |
| Profile Triggers | Data and infrastructure | Database functions | Rebuilds aggregate fraud profiles from reports |
| Native Reputation Store | Data and infrastructure | Android Room database | Holds local call and SMS reputation records |
| AsyncStorage | Data and infrastructure | Device key-value store | Holds local session and report-cache data |
