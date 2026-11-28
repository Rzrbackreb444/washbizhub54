# Multi-Tenant SaaS Platform: Enterprise & Healthcare

## Overview
This multi-tenant SaaS platform serves the laundromat industry via **WashBizHub.com** and healthcare education via **StrokeRecoveryAcademy.com**. WashBizHub.com provides business intelligence, market analysis, AI consulting, valuation tools, and the "CLEANBI System" for property analysis. StrokeRecoveryAcademy.com offers AI-powered courses, community features, tracking tools with an AI companion, and peer-to-peer knowledge sharing for stroke recovery. The platform utilizes multi-AI orchestration to deliver personalized experiences and expert insights across both verticals.

## User Preferences
Preferred communication style: Simple, everyday language.

**Development Philosophy:**
- ENHANCE existing features, don't rebuild from scratch
- NO creating duplicate/new pages when existing ones can be improved
- Keep codebase clean - delete orphaned files immediately
- One homepage, one version of each feature

Branding Guidelines:
- Do NOT use "Bloomberg of Laundromats" terminology - this branding has been retired
- WashBizHub is the dedicated platform for the laundry industry's largest community (74K+ Facebook group)
- Do NOT claim 74K+ are already on WashBizHub - reference the Facebook community as the foundation
- Unified WashBizHub Pro membership at $49/mo ($39/mo annual) - everything included
- Messaging emphasizes: dedicated platform, professional tools, industry community
- CLEANBI is the universal property intelligence scoring system

**74K+ Messaging Patterns (Approved):**
- Signup/Hero: "Built for the 74K-member Facebook community of laundromat professionals"
- Pro Upgrade: "Upgrade to WashBizHub Pro, the full suite built for our 74K-member Facebook community"
- Advertising/Partner: "Promote to the laundry industry's largest Facebook community (74K members)"
- About/Trust: "Origin: 74K-member Laundromat Owners Facebook community (est. 2015) - Dedicated platform launched 2024"
- Never imply 74K are on WashBizHub directly - always tie to Facebook group origin

**CLEANBI™ Grading System:**
- ONLY A, B, C are positive grades. NEVER use D or F grades.
- Everything below C is labeled "Needs Work" (encouraging, not negative)
- Grade thresholds:
  - A = 85+ (Excellent opportunity)
  - B = 70-84 (Good opportunity)
  - C = 55-69 (Fair opportunity)
  - Needs Work = Below 55 (Requires strategic improvements)
- Colors: A=#22C55E (green), B=#A3E635 (lime), C=#FBBF24 (amber), Needs Work=#C8A661 (gold)
- Opportunity levels should also be positive: "Gold Mine Zone", "High Opportunity", "Good Potential", "Room to Grow", "Strategic Location"

Owner Contact & Notifications:
- All AI chat widget messages trigger instant SMS + email notifications to owner (Nick Kremers, 479-883-4314, nick@washbizhub.com).

Laundromat Consultation Council:
- Human oversight by Nick Kremers on every consultation.
- All consultation requests sent to consult@washbizhub.com.

## System Architecture

### UI/UX Decisions
The frontend uses React 18, TypeScript, Wouter, Radix UI, shadcn/ui, and Tailwind CSS for responsive dashboards, data visualization, dark-theme maps, and a Chrome Web Store-like grading system. Premium designs feature brand colors (Navy, Gold), Bebas Neue typography, Framer Motion animations, and mega-menus.

### Technical Implementations
The frontend is built with Vite, TanStack Query, and PWA support. The backend uses Node.js/Express in TypeScript, providing RESTful JSON APIs and WebSockets. Data persistence is handled by Drizzle ORM with PostgreSQL (Neon serverless). Redis is used for pub/sub and caching. Authentication and RBAC are managed via Replit Auth (OIDC).

### Feature Specifications
- **Multi-tenancy:** Supports distinct platforms like WashBizHub and StrokeRecoveryAcademy.
- **AI Orchestration:** Integrates multiple AI models (OpenAI, Anthropic, Gemini, Perplexity, Grok) for personalized content, analysis, and RAG.
- **CLEANBI Explorer 3.0:** Provides a 17-factor weighted location scoring system with Google Maps and demographic data, evolving towards real-time equipment monitoring and competitive intelligence for all major laundromat equipment brands.
- **What-If Analysis Engine:** A 10-variable scenario modeling tool for financial projections with scenario saving and valuation impact analysis.
- **POS Command Center:** Enterprise dashboard for laundromat operations, order management, CRM, IoT machine status, and route planning.
- **IoT & Diagnostics:** Ingests sensor data for predictive maintenance and real-time machine monitoring.
- **Route Optimization:** Integrates Google Maps and OR-Tools.
- **Website Hosting:** Multi-tenant provisioning, custom domains, and CDN.
- **SEO & Marketing:** Includes AI-generated blogs, global email capture, and SEO/AEO tracking, with canonical redirect middleware for legacy URLs.
- **Regional Pricing System:** PPP-adjusted, multi-currency pricing for 220+ countries.
- **Deal Flow & Funding:** Features a "Deal Flow Dashboard" and a "Funding Marketplace."
- **Persona-Based Navigation:** Homepage PersonaSelector component with 3 tailored paths (Buyer/Investor, Owner/Operator, Seller/Broker).
- **Industry Benchmarks:** Displays real-time market data with data provenance badges.
- **Funding Wizard:** A 5-step intake wizard matching users with pre-vetted funding partners.
- **Laundromat Marketplace:** Enhanced US marketplace with advanced search, faceted filters, geo-radius search, and CLEANBI integration.
- **Broker Directory & Seller Assistance:** Directory of verified brokers and a dedicated page for selling laundromats.
- **Business Directory:** A "Verified Directory" for service providers.
- **Advertising & Promotions:** Includes a Facebook Group Advertising System and a Promo Code System.
- **WordPress-Style AdminBar:** Fixed top navigation for authenticated admin users.
- **Admin Analytics Dashboard:** Live analytics for revenue, user, and CLEANBI usage.
- **Revenue Funnel Tools:** "SBA Loan Readiness Checker" and an "AI Business Plan Generator."
- **Calculator & Formula Ecosystem:** Over 80 unique formulas for valuation, financial analysis, and operations.
- **Service Guy AI:** A protected diagnostic field tool for laundromat equipment repair with tiered subscriptions, voice input, photo diagnosis via Gemini Vision AI, job tracking, and invoicing.
- **Distributor Command Center:** Enterprise AI hub for equipment distributors with Fleet Health Dashboard, Parts Intelligence, AI Receptionist Console, and Technician Dispatch.
- **Unified Operator Dashboard:** Command center for laundromat operations with KPI cards, revenue charts, machine status, and activity feed.
- **Machine Booking System:** Time-slot reservation system with customer booking, real-time availability, and Stripe payment.
- **QR Code Generator:** Reusable component for loyalty cards, coupons, and custom text with WashBizHub branding.
- **POS Suite:** Complete point-of-sale system with transaction register, WDF pricing calculator, and shift management.
- **Template Vault:** Monetized template marketplace with tiered access for AI Business Plans, checklists, financial models, and more, including lead capture and Stripe checkout.
- **User Library:** Unified asset management page for purchased templates, calculator history, and course progress.
- **Book Studio (Illustrated Books):** Professional-grade book creation with AI-powered illustrated children's book support, offering various art styles, character management, and KDP-ready export.
- **AI Consultation Council:** Multi-expert AI panel on Products page with 7 interactive demos and tiered subscriptions for deal analysis.
- **Larry's Content Empire:** Comprehensive premium content creation and monetization platform for Larry Larsen, featuring a unified dashboard, AI enhancement suite (Content Polisher, SEO/AEO Analyzer, E-E-A-T Checker), diverse content types, consultation booking, and revenue analytics.
- **Blog Factory™:** Enterprise-grade content creation platform with multi-AI orchestration, SERP research, SEO-optimized blog generation, DALL-E 3 for featured images, one-click indexing, content plans, and a rate-limited external API with a credit system.

### System Design Choices
- **Data Storage:** PostgreSQL (Neon Serverless) with Drizzle ORM.
- **Caching & Messaging:** Redis for pub/sub, sessions, and caching.
- **Background Jobs:** BullMQ.
- **IoT Messaging:** EMQX (MQTT broker).
- **Authentication:** Replit Auth (OIDC) with PostgreSQL for sessions and RBAC.

## External Dependencies

### Payment Processing
- **Stripe:** Subscriptions, one-time payments, webhooks.
- **PayPal:** Alternative payments, international transactions.

### AI Services
- **OpenAI:** GPT-4o/4o-mini for deal scoring, content, RAG embeddings.
- **Anthropic Claude:** Complex reasoning, long-form analysis.
- **Google Gemini:** Research, data analysis, layout, equipment appraisal.
- **Perplexity:** Fact-based article generation.
- **Grok:** Trending topic content.

### UI Component Libraries
- **Radix UI:** Accessible, unstyled primitives.
- **Lucide React:** Icon library.
- **React Konva:** Canvas-based 2D design studio.
- **Chart.js / Recharts:** Data visualization.
- **React Hook Form + Zod:** Form validation.
- **@vis.gl/react-google-maps:** Google Maps integration.

### Third-Party Integrations
- **Amazon Affiliate Program:** Product Advertising API 5.0.
- **ATTOM Data:** Real estate and demographic data.
- **US Census Bureau:** Demographic data.
- **Mapbox:** Location mapping and analysis.
- **Resend/SendGrid:** Email services.
- **Twilio:** Two-way SMS for route optimization.
- **Google APIs:** Maps (JavaScript, Places, Geocoding, Distance Matrix), AI/ML (Vision AI, Natural Language, Speech-to-Text), Data (Solar API, Air Quality), Workspace (Sheets, Docs, Drive), Analytics (GA4, Search Console), Indexing API.
- **IndexNow:** Search engine indexing (Bing, Yahoo, Yandex, DuckDuckGo).