# Product Requirement Document (PRD)

## Project Name: ResumeForge ( Web App)

**Author:** Himanshu Rajendra Vishwakarma

**Target Audience:** Developers, Software Engineers, Tech Professionals, and Students

---

## 1. Product Overview & Core Value

ResumeForge is a clean, minimal desktop web application that removes the friction of resume tailoring. Instead of manually editing text files for every job application, tech professionals upload their LinkedIn profile PDF and connect their GitHub. The platform analyzes any target Job Description (JD), selectively interviews the user to fill technical gaps, and outputs optimized, compile-ready LaTeX code for an ATS-friendly professional resume.

---

## 2. User Architecture & Flow

1. **Onboarding:** User signs up/logs in $\rightarrow$ Completes profile setup (Name, Phone) $\rightarrow$ Uploads LinkedIn profile text via a manual "Save to PDF" upload block $\rightarrow$ Connects GitHub account via OAuth.
2. **Main Dashboard:** A minimal interface.
* **Left Sidebar:** Navigation links for Chat History, LaTeX Converter Tool, and Profile Settings (at the bottom).
* **Center Panel:** A prominent AI text input screen where users paste a target JD.


3. **The Engagement Loop:** Clicking enter triggers the backend AI engine. If technical gaps exist, the dashboard transitions into a fast conversational terminal presenting 1–8 dynamic questions.
4. **The Output:** Upon completion, raw LaTeX code is rendered in the center panel with a quick "Copy Code" feature.
5. **The Live Editor:** User clicks the LaTeX Converter tool in the sidebar, loading a split-screen interface (Left Side: Code Editor Input; Right Side: Live PDF Preview and Local Download button).

---

## 3. Technical & Feature Requirements

### FR-01: Onboarding Data Ingestion

* **LinkedIn PDF Parser:** Must parse structured text from standard LinkedIn "Save to PDF" exports natively without breaking layout strings.
* **GitHub OAuth Integration:** Must securely connect to the GitHub API to fetch a user's repository names, descriptions, primary languages, and README files.

### FR-02: Intelligent Filtering & Dynamic Interview

* **Gaps Assessment Engine:** The LLM backend must cross-reference parsed profile data against the pasted JD.
* **Dynamic Interview UI:** An interactive chat UI that activates only when the AI detects missing core competencies, capping questions at a maximum of 8.

### FR-03: LaTeX Code Generation & Page Constraints

* **Strict Budget System:** The system must programmatically choose or adjust the LaTeX document geometry based on experience depth to strictly respect page limits (1 page for juniors, maximum 4 pages for seniors).
* **Code Separation:** The application must present the generated raw text code explicitly so developers can copy it directly into their personal workflows.

### FR-04: LaTeX Converter & Live Sandbox

* **Split View Sandbox:** A dual-pane component inside the desktop view.
* Left pane: Interactive text area for code modifications.
* Right pane: Real-time compiled PDF document layout viewer.


* **Local Compilation/Export:** A fast compilation step that allows users to instantly download the rendered layout as a PDF file straight to their local machine storage.

---

## 4. Non-Functional Requirements (NFRs)

* **Design Aesthetic:** Strictly minimalist, clean, dark/light theme options, zero-clutter layout optimized for desktop viewports.
* **Performance:** GitHub repo caching to ensure the AI engine doesn't re-fetch data on every single JD paste action.
* **Privacy:** User uploaded documents and code strings must remain secure and isolated to their specific account workspace session.

---
