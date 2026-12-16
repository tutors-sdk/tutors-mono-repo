# Tutors Monorepo - Architecture Documentation

> **Version:** 1.0.0  
> **Last Updated:** July 2026  
> **Purpose:** Comprehensive architectural overview, onboarding guide, and reference for the Tutors monorepo ecosystem

---

## Table of Contents

1. [Overview](#overview)
2. [Monorepo Architecture](#monorepo-architecture)
3. [Technology Stack](#technology-stack)
4. [Package Structure](#package-structure)
5. [JSR Subsystem](#jsr-subsystem)
6. [Svelte Package Ecosystem](#svelte-package-ecosystem)
7. [Applications](#applications)
8. [Services](#services)
9. [Content Generation Pipeline](#content-generation-pipeline)
10. [Reader Application Flow](#reader-application-flow)
11. [Dependency Graph](#dependency-graph)
12. [Data Flow](#data-flow)
13. [Development Workflow](#development-workflow)
14. [Deployment Strategy](#deployment-strategy)
15. [Contributing Guidelines](#contributing-guidelines)

---

## Overview

The **Tutors Monorepo** is a comprehensive workspace containing the complete Tutors educational platform ecosystem. It unifies course generation tools, UI component libraries, reader applications, and real-time services into a single, well-architected repository using pnpm workspaces.

### Key Capabilities

**Course Generation**:
- Transform markdown-based content into structured course data
- Generate JSON representations or static HTML
- CLI tools for content authors

**Course Reading**:
- Interactive web-based course viewer
- Real-time student presence tracking
- Analytics and engagement metrics
- Multiple theme and layout options

**Platform Features**:
- Multi-language support (i18n)
- Accessibility features (dyslexia-friendly fonts, reduced motion)
- GitHub OAuth authentication
- Live collaboration via WebSockets
- Course cataloging and discovery

### Ecosystem Components

This monorepo contains **4 distinct subsystems**:

1. **Foundation packages** (mostly `src/course/`) - TypeScript libraries for course generation and data models, shipped to lecturers as the `tutors` npm package
2. **Svelte Packages** - UI components and services for web applications
3. **Applications** - End-user facing applications (reader, catalogue, live, time)
4. **Services** - Backend infrastructure (Supabase Realtime for presence)

---

## Monorepo Architecture

### Workspace Structure

The repository uses **pnpm workspaces** for package management, enabling:

- Shared dependencies across packages
- Fast installation and linking
- Workspace protocol (`workspace:*`) for internal dependencies
- Independent versioning of packages

**Workspace Configuration** (`pnpm-workspace.yaml`):

```yaml
packages:
  - "src/apps/*"
  - "src/apps/cli/npm/*"
  - "src/course/*"
  - "src/course/generator/*"
  - "src/ui/*"
  - "src/services/*"
  - "src/services/community/*"
  - "src/services/identity/*"
  - "src/platform/*"
```

Packages are grouped by area under `src/` (see [README.md](../README.md#structure)). On top of the layers below,
one rule keeps the areas apart: `course ← platform ← services ← ui ← apps`.

### Architectural Layers

The monorepo follows a **layered architecture** with clear dependency boundaries:

```
┌─────────────────────────────────────────────────────────┐
│                   Applications Layer                     │
│        (reader, catalogue, live, time)                   │
│        Consumes: All Svelte packages                     │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│               Svelte Packages Layer                      │
│   UI Components, Themes, Services, State Management      │
│        Consumes: JSR packages, utils                     │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│                JSR Packages Layer                        │
│     Core Models, Time Tracking, Generation Tools         │
│                    (Node)                                │
│                 No dependencies                          │
└─────────────────────────────────────────────────────────┘
```

### Key Principles

1. **Bottom-Up Dependencies**: Lower layers never depend on higher layers. `pnpm test:runway` fails on any new upward import; the ones that predate the rule are listed in `tests/architecture/known-violations.txt`, which may only shrink
2. **Package Isolation**: Each package has clear boundaries and responsibilities
3. **Shared Types**: JSR packages provide TypeScript types used across the ecosystem
4. **One runtime**: the course tools run on Node, from npm (`npx tutors`) or as a release's single executable (issue #640)
5. **Svelte-Specific**: Svelte packages leverage Svelte 5 reactivity

---

## Technology Stack

### Core Technologies

**Build & Package Management**:
- **pnpm 8+**: Fast, disk-efficient package manager with workspace support
- **Vite 8.x**: Next-generation build tool and dev server
- **TypeScript 6**: Type-safe development across all packages

**Runtime Environments**:
- **Node.js 26.13+**: For Svelte packages and applications (`engines.node` in `package.json`)
- **Browser**: For client-side applications

**Frontend Framework**:
- **Svelte 5**: Reactive UI framework with runes-based state
- **SvelteKit 3**: Full-stack framework with SSR/CSR
- **Tailwind CSS 4**: Utility-first styling
- **Skeleton UI 5**: Svelte component library

**Content Processing**:
- **markdown-it**: Markdown parsing
- **Shiki**: Syntax highlighting
- **Marp**: Presentation rendering
- **Mermaid**: Diagram rendering
- **PDF.js**: PDF viewing

**Backend Services**:
- **Supabase**: Database, authentication, analytics
- **Supabase Realtime**: Real-time broadcast communication (presence, live activity)
- **Better Auth**: GitHub OAuth integration

**Course tools** (the `tutors` npm package):
- **Vento**: Template engine for HTML generation
- **archiver**: ZIP file creation
- **front-matter**: YAML parsing

---

## Package Structure

### Directory Layout

```
tutors-mono-repo/
├── packages/
│   ├── jsr/                    # Foundation packages (named for when they were on JSR)
│   │   ├── model/              # @tutors/tutors-model-lib
│   │   ├── time/               # @tutors/tutors-time-lib
│   │   ├── gen/                # @tutors/tutors-gen-lib
│   │   ├── tutors/             # @tutors/tutors (JSON course generator CLI)
│   │   ├── tutors-lite/        # @tutors/tutors-lite (static HTML generator CLI)
│   │   ├── create/             # @tutors/tutors-create (course scaffolder)
│   │   ├── types/              # @tutors/tutors-types (shared types)
│   │   ├── identity/           # @tutors/identity (identity contracts)
│   │   ├── realtime/           # @tutors/realtime (Realtime port and budgeted gateway)
│   │   └── tutors-cli/         # the one tutors program (build, website, validate, import, rewire, create)
│   ├── npm/tutors/             # `tutors` on npm: tutors-cli bundled with the libraries above
│   ├── jsr-forward/            # last JSR versions of @tutors/tutors, tutors-lite, tutors-create: forward to npm
│   │
│   └── svelte/                 # Svelte-specific packages
│       ├── runes/              # @tutors/runes
│       ├── course/             # @tutors/course
│       ├── themes/             # @tutors/themes
│       ├── community/          # @tutors/community
│       ├── connect/            # @tutors/connect
│       ├── realtime-supabase/  # @tutors/realtime-supabase (Supabase Realtime adapter)
│       ├── ui-primitives/      # @tutors/ui-primitives
│       ├── ui-navigators/      # @tutors/ui-navigators
│       ├── ui-components/      # @tutors/ui-components
│       ├── app-config/         # @tutors/app-config (shared vite/svelte build config)
│       └── utils/              # Utility packages
│           ├── logger/         # @tutors/logger
│           ├── a11y/           # @tutors/a11y
│           └── i18n/           # @tutors/i18n
│
├── src/apps/
│   ├── reader/                 # Main course reader application
│   ├── catalogue/              # Course catalog/discovery
│   ├── live/                   # Live presence tracking
│   └── time/                   # Student activity & time tracking dashboard
│
├── pnpm-workspace.yaml         # pnpm workspace configuration
└── package.json                # Root package configuration
```

### Package Naming Convention

**Foundation packages**: `@tutors/tutors-[name]-lib` or `@tutors/[name]`
- Private pnpm workspace packages; the course tools among them are bundled into the `tutors` npm package
- Versions already on JSR stay there; no new library versions are published to JSR

**Svelte Packages**: `@tutors/[name]`
- Internal workspace packages
- Svelte 5 specific with `.svelte.ts` reactive files

---

## JSR Subsystem

The foundation layer (the Node packages, mostly in `src/course/`; the section keeps its name from when they were published to JSR) holds the core data models, course generation tools and CLI utilities. They run on Node; lecturers get them as the `tutors` npm package.

### Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                         JSR Subsystem                                │
│                               (Node)                                 │
│                                                                      │
│  ┌──────────┐  ┌────────┐  ┌──────────┐  ┌──────────┐  ┌────────┐  │
│  │  Model   │  │  Time  │  │   Gen    │  │  Tutors  │  │ Tutors │  │
│  │  (Core)  │  │(Track) │  │(Gener.)  │  │  (JSON)  │  │  Lite  │  │
│  └────┬─────┘  └───┬────┘  └────┬─────┘  └────┬─────┘  └───┬────┘  │
└───────┼────────────┼────────────┼──────────────┼────────────┼────────┘
        │            │            │              │            │
        └────────────┴────────────┴──────────────┴────────────┘
        Bundled into the tutors npm package (npx tutors)
```

### 1. Model Package (`src/course/model`)

**Package Name**: `@tutors/tutors-model-lib`  
**Purpose**: Core data structures, types, and utilities

#### Key Responsibilities

- **Type Definitions**: TypeScript interfaces for all learning objects
- **Data Models**: Course, Topic, Lab, Talk, Video, Note, etc.
- **Markdown Processing**: markdown-it configuration and plugins
- **Utility Functions**: Tree traversal, search, course utilities

#### Core Types

```typescript
// Learning Object (Lo) - The fundamental unit
interface Lo {
  type: LoType;              // "course" | "topic" | "lab" | "talk" | etc.
  title: string;             // Display title
  summary?: string;          // Optional description
  route: string;             // URL path
  img?: string;              // Card image
  video?: string;            // Video URL
  pdf?: string;              // PDF URL
  icon?: IconType;           // Icon configuration
  los?: Lo[];                // Child learning objects
  hide?: boolean;            // Hide from navigation
  // ... additional properties
}

// Course - Top-level container
interface Course extends Lo {
  type: "course";
  url: string;               // Base URL for assets
  topicIndex: Map<string, Lo>;
  labIndex: Map<string, Lo>;
  // ... indices for fast lookup
}

// Icon configuration
interface IconType {
  type: string;              // Icon type identifier
  color?: string;            // Icon color
}
```

#### File Structure

```
src/course/model/src/
├── tutors.ts                # Main export
├── types/
│   ├── learning-objects.ts # Lo, Course, Topic types
│   ├── icon-types.ts       # Icon configurations
│   ├── media-types.ts      # Video, PDF types
│   ├── calendar-types.ts   # Calendar structures
│   └── tutors-id-types.ts  # Identifier types
├── utils/
│   ├── lo-utils.ts         # Learning object utilities
│   ├── course-utils.ts     # Course tree manipulation
│   ├── markdown-utils.ts   # Markdown processing
│   └── markdown-plugins.ts # Custom markdown-it plugins
└── services/
    ├── lo-tree.ts          # Tree traversal and decoration
    └── search.ts           # Search functionality
```

#### Usage Example

```typescript
import { type Course, type Lo } from "@tutors/tutors-model-lib";

// Traverse course tree
function visitLo(lo: Lo, visitor: (lo: Lo) => void) {
  visitor(lo);
  lo.los?.forEach((child) => visitLo(child, visitor));
}
```

### 2. Time Package (`src/services/time`)

**Package Name**: `@tutors/tutors-time-lib`  
**Purpose**: Analytics, time tracking, and learning metrics

#### Key Responsibilities

- **Event Tracking**: Learning event capture and storage
- **Calendar Models**: Time-based activity views
- **Lab Analytics**: Step-by-step progress tracking
- **Supabase Integration**: Data persistence layer

#### Core Services

```typescript
// TutorsTime - Main analytics service
interface TutorsTime {
  logLearningEvent(event: LearningEvent): Promise<void>;
  getCourseMetrics(courseId: string): Promise<CourseMetrics>;
  getStudentActivity(userId: string): Promise<Activity[]>;
}

// CourseTime - Course-specific analytics
interface CourseTime {
  calendar: CalendarModel;
  labs: Map<string, LabModel>;
  calculateEngagement(userId: string): number;
}
```

#### Data Models

```typescript
interface LearningEvent {
  userId: string;
  courseId: string;
  loRoute: string;
  loType: string;
  timestamp: Date;
  duration?: number;
}

interface CalendarModel {
  days: Map<string, DayActivity>;
  weeks: WeekActivity[];
  totalTime: number;
}

interface LabModel {
  labId: string;
  steps: StepActivity[];
  completionRate: number;
}
```

#### File Structure

```
src/services/time/src/
├── index.ts                # Main export
├── types/
│   ├── tutors-time-types.ts
│   ├── calendar-types.ts
│   ├── lab-types.ts
│   └── tutors-connect-types.ts
├── services/
│   ├── tutors-time.ts      # Main analytics service
│   ├── course-time.ts      # Course metrics
│   ├── base-calendar-model.ts
│   ├── base-lab-model.ts
│   └── supabase.ts         # Supabase client
└── utils/
    ├── calendar-utils.ts
    └── lab-utils.ts
```

### 3. Gen Package (`src/course/generator`)

**Package Name**: `@tutors/tutors-gen-lib`  
**Purpose**: Course content generation from markdown source

#### Key Responsibilities

- **Content Parsing**: Read markdown files and extract metadata
- **JSON Generation**: Create `tutors.json` course structure
- **HTML Generation**: Create static HTML for tutors-lite
- **Asset Processing**: Copy and organize course assets
- **Template Rendering**: Vento-based HTML templates

#### Generation Pipeline

```
Markdown Source Files
        │
        ▼
┌─────────────────┐
│  Course Builder │  ← Parse folder structure
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Resource Builder│  ← Extract metadata from markdown
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Template Engine │  ← Render with Vento (for HTML mode)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Course Emitter  │  ← Write JSON or HTML output
└─────────────────┘
```

#### Key Components

**CourseBuilder** (`services/course-builder.ts`):
- Scans folder structure
- Identifies learning object types from folder/file patterns
- Builds hierarchical course tree

**ResourceBuilder** (`services/resource-builder.ts`):
- Reads markdown frontmatter (YAML)
- Extracts title, summary, images
- Processes content markdown

**TemplateEngine** (`templates/template-engine.ts`):
- Loads Vento templates for HTML generation
- Renders Lo-specific views (Lab.vto, Talk.vto, etc.)
- Applies theme styles

**CourseEmitter** (`services/course-emitter.ts`):
- Writes `tutors.json` (for reader consumption)
- OR generates `html/` folder (for tutors-lite)

#### File Structure

```
src/course/generator/src/
├── services/
│   ├── course-builder.ts   # Folder parsing
│   ├── resource-builder.ts # Metadata extraction
│   └── course-emitter.ts   # Output generation
└── templates/
    ├── template-engine.ts  # Vento integration
    ├── template-writer.ts  # Writes the bundled templates for a static build
    ├── vento-templates.ts  # Generated from vento/ (pnpm generate:vento-templates)
    ├── styles.ts           # CSS injection
    ├── utils.ts
    └── vento/              # HTML templates
        ├── Composite.vto
        ├── Lab.vto
        ├── Talk.vto
        ├── Topic.vto
        └── components/
            ├── cards/
            ├── navigators/
            └── ...
```

#### Folder Structure Convention

Example source structure:

```
my-course/
├── properties.yaml         # Course metadata
├── topic-01/
│   ├── unit-1/            # Unit container
│   │   ├── book-a/        # Lab (folder with steps)
│   │   │   ├── book-a.md  # Lab overview
│   │   │   ├── 01.md      # Step 1
│   │   │   ├── 02.md      # Step 2
│   │   │   └── archives/  # Archives
│   │   ├── talk-1.md      # Talk (markdown)
│   │   └── video-1.md     # Video (markdown with video URL)
│   └── properties.yaml
└── topic-02/
    └── ...
```

Generated output (JSON mode):

```
json/
├── tutors.json            # Course tree structure
├── topic-01/
│   ├── book-a/
│   │   ├── book-a.json   # Lab step data
│   │   └── ...
│   └── ...
└── ...
```

### 4. Tutors Package (`src/course/generator/tutors`)

**Package Name**: `@tutors/reader` (or `@tutors/tutors`)  
**Purpose**: CLI entry point for course generation

#### Key Responsibilities

- **CLI Interface**: Command-line tool for authors
- **Orchestration**: Coordinates gen package services
- **Configuration**: Reads the course folder and environment

#### Usage

```bash
# Generate JSON course
npx tutors build

# Or from this checkout
node node_modules/tsx/dist/cli.mjs src/course/generator/tutors/main.ts
```

#### File Structure

```
src/course/generator/tutors/
├── package.json           # workspace package
├── main.ts                # CLI entry point
└── readme.md              # Usage documentation
```

#### main.ts Structure

```typescript
import { CourseBuilder, CourseEmitter } from "@tutors/tutors-gen-lib";

// Parse command-line args
const args = parseArgs(process.argv.slice(2));

// Build course from source folder
const builder = new CourseBuilder(args.source);
const course = await builder.build();

// Emit JSON or HTML
const emitter = new CourseEmitter(args.output, args.mode);
await emitter.emit(course);

console.log(`Course generated: ${args.output}`);
```

### 5. Tutors Lite Package (`src/course/generator/tutors-lite`)

**Package Name**: `@tutors/tutors-lite`  
**Purpose**: CLI entry point for static HTML course generation

#### Key Responsibilities

- **Static HTML Generation**: Produces a self-contained `html/` folder that can be opened locally or deployed to any static host
- **Offline Capable**: Generated courses work without a backend — no authentication, analytics, or real-time features
- **Template Rendering**: Uses Vento templates to produce responsive HTML pages for all learning object types

#### Usage

```bash
# Generate static HTML course
npx tutors website

# Or from this checkout
node node_modules/tsx/dist/cli.mjs src/course/generator/tutors-lite/main.ts
```

#### How It Differs from `tutors`

| | `tutors` (JSON) | `tutors-lite` (HTML) |
|---|---|---|
| Output | `json/tutors.json` | `html/` folder with `index.html` per page |
| Requires reader app | Yes | No — self-contained static site |
| Analytics/auth | Supported via Supabase | Not available |
| Hosting | Needs tutors reader deployment | Any static host or local file:// |

#### File Structure

```
src/course/generator/tutors-lite/
├── package.json           # workspace package
├── main.ts                # CLI entry point; sets the exit status runTutorsLite returns
└── src/run.ts             # runTutorsLite: build html/, exit 1 on missing course.md or failed generation
                           # (CLI exit status tested in tests/unit/tutors-lite)
```

### Publishing the course tools

Issue #640 moved the course tools from JSR and Deno to npm and Node:

- `src/apps/cli/npm/tutors` bundles `src/apps/cli` with the libraries it is made of and is published to npm as
  `tutors`, with provenance, through npm trusted publishing (`npm-publish.yml`, Rules 0804-0805).
- Each release attaches the same program as a Node single executable per target (`tutors-cli-release.yml`, Rule 0778).
- `tools/jsr-forward` holds the last JSR versions of `@tutors/tutors`, `@tutors/tutors-lite` and
  `@tutors/tutors-create`; each runs the matching `tutors` command from npm, so the `deno run -A jsr:@tutors/...` build
  commands in existing courses keep working (Rules 0775, 0807). It is the one place Deno is still used.
  Publishing them waits on the repository variable `PUBLISH_JSR_FORWARDERS`: until it is set, JSR keeps serving the
  versions it has and existing courses build exactly as they do today.

```bash
npx tutors build            # json/ for the reader
npx tutors website          # html/, a site of its own
npx tutors validate         # check a course folder
```

---

## Svelte Package Ecosystem

The Svelte subsystem provides **reactive UI components**, **services**, and **state management** for web applications. All packages leverage Svelte 5's runes-based reactivity.

### Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│              Svelte Package Ecosystem                    │
│                                                           │
│  ┌──────────────┐                                        │
│  │ UI Components │  (Domain views, pre-compiled CSS)      │
│  └──────┬────────┘                                        │
│         │                                                  │
│  ┌──────┴─────────┐                                       │
│  │ UI Navigators  │  (Shell, navbars, layout switchers)   │
│  └──────┬─────────┘                                       │
│         │                                                  │
│  ┌──────┴─────────┐                                       │
│  │ UI Primitives  │  (Icon, Menu, Sidebar, shared comps)  │
│  └──────┬─────────┘                                       │
│         │                                                  │
│  ┌──────┴──┐  ┌───────────┐  ┌────────┐  ┌──────────┐  │
│  │ Connect │  │ Community │  │ Themes │  │  i18n    │  │
│  │ (Auth)  │  │ (Anal.)   │  │(Styles)│  │  a11y    │  │
│  └────┬────┘  └─────┬─────┘  └───┬────┘  └────┬─────┘  │
│       └──────────────┴────────────┴────────────┘         │
│                       │                                   │
│  ┌──────────┐  ┌─────┴──────┐  ┌─────────────────────┐  │
│  │  Runes   │  │   Course   │  │   Utils (logger)    │  │
│  │ (State)  │  │(Processing)│  │                     │  │
│  └──────────┘  └────────────┘  └─────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### Layer Structure

**Foundation (Layer 1)**:
- `runes` - Reactive state management
- `utils/logger` - Logging
- `utils/runtime` - Server runtime seams: the clock (`now()`, frozen by `HARNESS_NOW` for the release harness) and the `/version` endpoint. No dependencies

**Core (Layer 2)**:
- `course` - Course data processing
- `utils/a11y` - Accessibility
- `utils/i18n` - Internationalization

**Features (Layer 3)**:
- `themes` - Theme management
- `community` - Analytics and presence
- `connect` - Authentication

**UI (Layer 4)**:
- `ui-primitives` - Primitive UI components and shared components (Icon, Menu, Sidebar, Image, LoContextTreeView, StudentCard)
- `ui-navigators` - Navigation components (MainNavigator, SecondaryNavigator, Footer, TutorsShell, buttons, layout switchers)
- `ui-components` - Domain UI components (learning objects, time views) + pre-compiled CSS

### 1. Runes Package (`src/platform/runes`)

**Package Name**: `@tutors/runes`  
**Purpose**: Global reactive state using Svelte 5 runes

#### Key Exports

```typescript
// Lazy-initialized reactive state
export const currentCourse: {
  get value(): Course | null;
  set value(v: Course | null);
};

export const currentLo: {
  get value(): Lo | null;
  set value(v: Lo | null);
};

export const currentLabStepIndex: {
  get value(): number;
  set value(v: number);
};

export const layout: {
  get value(): "expanded" | "compacted";
  set value(v: "expanded" | "compacted");
};

export const transientUpdate: {
  get value(): boolean;
  set value(v: boolean);
};
```

#### Implementation Pattern

```typescript
// index.svelte.ts (must use .svelte.ts extension for runes)
import type { Course } from "@tutors/tutors-model-lib";

const rune = <T>(initialValue: T) => {
  let _rune = $state(initialValue);
  return {
    get value() { return _rune; },
    set value(v: T) { _rune = v; }
  };
};

// Lazy initialization to avoid SSR issues
let _currentCourse: ReturnType<typeof rune<Course | null>> | null = null;

export const currentCourse = {
  get value() {
    return (_currentCourse ??= rune(null)).value;
  },
  set value(v) {
    (_currentCourse ??= rune(null)).value = v;
  }
};
```

#### Usage in Components

```svelte
<script lang="ts">
  import { currentCourse } from "@tutors/runes";

  $effect(() => {
    if (currentCourse.value) {
      console.log("Course changed:", currentCourse.value.title);
    }
  });
</script>

<h1>{currentCourse.value?.title}</h1>
```

### 2. Course Package (`src/services/course`)

**Package Name**: `@tutors/course`  
**Purpose**: Course loading, processing, and markdown rendering

#### Sub-modules

**Course Service** (`course/services/course.svelte.ts`):
- Fetches course JSON from CDN
- Caches loaded courses
- Manages lab instances
- Decorates course tree with URLs

**Live Lab** (`course/services/live-lab.ts`):
- Manages lab step navigation
- Fetches markdown content for steps
- Converts markdown to HTML
- Tracks current step state

**Live Notebook** (`course/services/live-notebook.ts`):
- Manages Jupyter notebook rendering
- Cell-by-cell content processing

**Lo Tree** (`course/services/lo-tree.ts`):
- Tree traversal utilities
- URL decoration
- Index building (topicIndex, labIndex, etc.)

**Markdown Service** (`markdown/services/markdown.svelte.ts`):
- Markdown-to-HTML conversion
- Syntax highlighting with Shiki
- Mermaid diagram rendering
- Marp presentation rendering
- Code block copy button action

#### File Structure

```
src/services/course/src/
├── course/
│   ├── index.ts
│   ├── types.ts
│   └── services/
│       ├── course.svelte.ts
│       ├── live-lab.ts
│       ├── live-notebook.ts
│       └── lo-tree.ts
├── markdown/
│   ├── index.ts
│   ├── types.ts
│   ├── services/
│   │   ├── markdown.svelte.ts
│   │   ├── marp-renderer.ts
│   │   └── mermaid-action.ts
│   └── actions/
│       └── copy-code-action.ts
└── index.ts
```

#### Usage Example

```typescript
import { courseService } from "@tutors/course";

// Load course
const course = await courseService.readCourse("my-course-id", fetch);

// Load lab
const lab = await courseService.readLab(course, "lab-01", fetch);
await lab.loadStep("01");

// Render markdown
import { markdownService } from "@tutors/course";
const html = await markdownService.renderMarkdown(content);
```

### 3. Themes Package (`src/ui/themes`)

**Package Name**: `@tutors/themes`  
**Purpose**: UI theming, icons, and display modes

#### Features

- **Display Modes**: Light/dark theme toggle
- **Icon Sets**: Multiple icon theme choices (Fluent, Hero, Easter, Festive)
- **Layouts**: Expanded/compacted card layouts
- **Card Styles**: Portrait/landscape/circular card modes
- **Festive Mode**: Snow animation effect

#### Theme Service

```typescript
export const themeService: ThemeService = {
  // Display mode
  currentDisplayMode: $state("light"),
  toggleDisplayMode(): void,
  setDisplayMode(mode: "light" | "dark"): void,

  // Icons
  currentIconSet: $state("fluent"),
  setIconSet(set: string): void,
  getIcon(type: string): IconType,

  // Layouts
  currentLayout: $state("expanded"),
  setLayout(layout: "expanded" | "compacted"): void,

  // Card styles
  currentCardStyle: $state("portrait"),
  setCardStyle(style: "portrait" | "landscape" | "circular"): void,

  // Persistence
  initDisplay(): void,
  saveTheme(): void
};
```

#### File Structure

```
src/ui/themes/src/
├── index.ts
├── types.ts
├── services/
│   └── themes.svelte.ts
├── icons/
│   ├── fluent-icons.ts
│   ├── hero-icons.ts
│   ├── easter-icons.ts
│   └── festive-icons.ts
├── styles/
│   ├── tutors.css
│   ├── classic.css
│   ├── dyslexia.css
│   ├── easter.css
│   ├── prose-headings.css
│   └── card-styles.ts
└── events/
    ├── festive.svelte.ts
    └── snow.ts
```

### 4. Community Package (`src/services/community`)

**Package Name**: `@tutors/community`  
**Purpose**: Analytics, real-time presence, and social features

#### Sub-services

**Analytics Service**:
- Tracks page views and learning events
- Sends data to Supabase

**Presence Service**:
- Course-specific student presence
- Real-time status updates via Supabase Realtime

**Live Service**:
- Platform-wide live activity monitoring
- Online student count

**Catalogue Service**:
- Course directory management
- Visit statistics

#### File Structure

```
src/services/community/src/
├── index.ts
├── types.svelte.ts
├── services/
│   ├── analytics.svelte.ts
│   ├── presence.svelte.ts
│   ├── live.svelte.ts
│   └── catalogue.ts
└── utils/
    └── supabase-client.ts
```

### 5. Connect Package (`src/services/identity/connect`)

**Package Name**: `@tutors/connect`  
**Purpose**: User authentication and session management

#### Features

- GitHub OAuth integration
- User profile management
- Session persistence (localStorage or Supabase)
- Course access control

#### File Structure

```
src/services/identity/connect/src/
├── index.ts
├── types.ts
├── services/
│   ├── connect.svelte.ts
│   ├── localStorageProfile.ts
│   └── supabaseProfile.svelte.ts
└── utils/
    └── allCourseAccess.ts
```

### 6. UI Primitives Package (`src/ui/primitives`)

**Package Name**: `@tutors/ui-primitives`  
**Purpose**: Low-level, reusable primitive UI components and shared components

#### Components

**Primitive Components**:
- **Icon** - Iconify-based icon rendering with theme-aware type mapping
- **IconBar** - Horizontal icon strip
- **Image** - Responsive image with fallback
- **Menu / MenuItem** - Dropdown menu system
- **Sidebar** - Collapsible navigation sidebar
- **SetuIcon / TutorsIcon** - Branding icons

**Shared Components**:
- **LoContextTreeView** - Learning object context tree display; the caller passes `isVisible`, so the primitive never reads lock state
- **LoReference** - Learning object reference display
- **StudentCard** - Student information card

**Utilities**:
- **animations.ts** - Shared animation helpers
- **sanitize.ts** - HTML sanitization utilities

#### File Structure

```
src/ui/primitives/src/
├── index.ts
├── _safelist.svelte
├── components/
│   ├── Icon.svelte
│   ├── IconBar.svelte
│   ├── Image.svelte
│   ├── Menu.svelte
│   ├── MenuItem.svelte
│   ├── Sidebar.svelte
│   ├── SetuIcon.svelte
│   ├── TutorsIcon.svelte
│   ├── LoContextTreeView.svelte
│   ├── LoReference.svelte
│   └── StudentCard.svelte
└── utils/
    ├── animations.ts
    └── sanitize.ts
```

### 7. UI Navigators Package (`src/ui/navigation`)

**Package Name**: `@tutors/ui-navigators`  
**Purpose**: Navigation and shell components

This package sits between `ui-primitives` and `ui-components` in the dependency chain. It provides the main application shell, navigation bars, and layout switching components. The one-directional dependency flow is: `ui-components` -> `ui-navigators` -> `ui-primitives`.

#### Key Components

- **TutorsShell** - Main app shell providing header, main content area, and footer layout
- **MainNavigator** - Primary navigation bar
- **SecondaryNavigator** - Secondary navigation bar
- **LayoutMenu** - Layout switching menu
- **Calendar** - Calendar view component
- **CourseContext** - Course context display
- **LoContextTree** - Loads content locks through `@tutors/rbac` and tells `LoContextTreeView` which learning objects to show

#### Subdirectories

- `buttons/` - Navigation buttons (Breadcrumbs, SearchButton, TocButton)
- `footers/` - Footer components (Footer, TutorsMessage)
- `layout/` - Layout switchers (ThemeSwitcher, LanguageSwitcher)
- `titles/` - Title components (CourseTitle, TutorsTitle)
- `tutors-connect/` - Authentication UI (AnonProfile, ConnectedProfile)

#### File Structure

```
src/ui/navigation/src/
├── index.ts
├── TutorsShell.svelte
├── MainNavigator.svelte
├── SecondaryNavigator.svelte
├── LayoutMenu.svelte
├── Calendar.svelte
├── CourseContext.svelte
├── LoContextTree.svelte
├── buttons/
├── footers/
├── layout/
├── titles/
└── tutors-connect/
```

#### Dependencies

- `@tutors/ui-primitives` - Primitive UI components
- `@tutors/themes` - Theming and display modes
- `@tutors/i18n` - Internationalization
- `@tutors/a11y` - Accessibility
- `@tutors/runes` - Reactive state
- `@tutors/community` - Analytics and presence
- `@tutors/connect` - Authentication
- `@tutors/course` - Course processing
- `@tutors/logger` - Logging
- `@tutors/tutors-model-lib` - Core data models

### 8. UI Components Package (`src/ui/components`)

**Package Name**: `@tutors/ui-components`  
**Purpose**: High-level, domain-specific UI components

This package depends on both `@tutors/ui-navigators` and `@tutors/ui-primitives`. Like them it has no build step: it exports its `src/` files, which the apps compile. It ships no compiled CSS either: each application imports `@tutors/ui-components/styles.css` in its own `app.css`, and that file's `@source` directives point the application's Tailwind build at `ui-navigators` and `ui-primitives` for Tailwind class detection.

#### Component Categories

**Learning Object Components**:
- `content/` - Lab, Notebook, Talk, Video, Calendar, Note, and the quiz (`content/quiz/`)
- `layout/` - Cards, Panels, Wall, Units
- `structure/` - Context, LoContext, CourseContext

**Time Components** (`time/`):
- Catalogue, Students, Courses

**Utilities** (`utils/`):
- Grid helpers

#### File Structure

```
src/ui/components/src/
├── styles.css              # Tailwind/Skeleton entry point (with @source directives)
├── _dynamic-classes.css    # Safelist for @apply directives
├── _safelist.svelte        # Safelist for dynamic template classes
├── content/                # what a learning object shows; content/quiz/ is the quiz
├── layout/
├── structure/
├── time/
├── validation/
└── utils/
```

### 9. Utility Packages (`src/platform/` and `src/ui/`)

**Logger** (`src/platform/logger/`):
- `@tutors/logger` - Structured logging (JSON in production, request lifecycle hooks)

**Accessibility** (`src/ui/accessibility/`):
- `@tutors/a11y` - Reduced motion detection

**Internationalization** (`src/platform/i18n/`):
- `@tutors/i18n` - Multi-language support (EN, DE, ES, FR, IT)

---

## Applications

### Application Architecture

All applications follow the **SvelteKit architecture**:

```
app/
├── src/
│   ├── routes/            # File-based routing
│   │   ├── +layout.svelte
│   │   ├── +page.svelte
│   │   └── [dynamic]/
│   ├── hooks.client.ts    # Client hooks
│   ├── hooks.server.ts    # Server hooks
│   ├── app.css           # Global styles
│   ├── app.html          # HTML template
│   └── app.d.ts          # TypeScript definitions
├── static/               # Static assets
├── vite.config.ts
└── package.json
```

### 1. Reader App (`src/apps/reader`)

**Purpose**: Main course reader application

**Route Groups**:
- `(auth)/` - Authentication routes
- `(course-reader)/` - Course content routes
- `(home)/` - Landing page and course list

**Key Routes**:
- `/` - Home/landing page
- `/course/[courseid]` - Course home
- `/topic/[courseid]/[...loid]` - Topic page
- `/lab/[courseid]/[...loid]` - Lab viewer
- `/talk/[courseid]/[...loid]` - Talk viewer
- `/video/[courseid]/[...loid]` - Video player
- `/note/[courseid]/[...loid]` - PDF viewer
- `/notebook/[courseid]/[...loid]` - Notebook viewer
- `/time/[courseid]` - Analytics dashboard
- `/search/[courseid]` - Course search

**Environment Configuration**:

```env
# Anon mode (no backend)
PUBLIC_ANON_MODE=TRUE

# Or full mode with services
PUBLIC_SUPABASE_URL=...
PUBLIC_SUPABASE_ANON_KEY=...
PRIVATE_AUTH_GITHUB_ID=...
PRIVATE_AUTH_GITHUB_SECRET=...
PRIVATE_AUTH_SECRET=...
```

### 2. Catalogue App (`src/apps/catalogue`)

**Purpose**: Course catalog and discovery

**Features**:
- Course listing with statistics
- Visit tracking
- Minimal UI for browsing

### 3. Live App (`src/apps/live`)

**Purpose**: Real-time student presence tracking

**Features**:
- Live student count per course
- Current page views
- Real-time updates via Supabase Realtime

### 4. Time App (`src/apps/time`)

**Purpose**: Student activity and time tracking dashboard

**URL**: [time.tutors.dev](https://time.tutors.dev)

**Features**:
- Calendar heatmaps showing daily/weekly student activity
- AG Grid-based lab and calendar data views with sortable columns
- Median engagement metrics across students
- Per-student activity drilldown with avatar, sentiment, and online status
- Moodle assignment sync via server-side API integration

**Key Dependencies**:
- `@tutors/tutors-time-lib` (workspace) — analytics models, Supabase queries, calendar/lab data structures
- `ag-grid-community` — data grids for lab steps, calendar entries, and median views
- `jheat.js` — calendar heatmap visualisation
- `@supabase/supabase-js` — direct Supabase access for time data

**Route Structure**:
- `/` — Course ID entry dialog
- `/[courseid]` — Redirects to medians view
- `/[courseid]/medians` — Median engagement across all students
- `/[courseid]/calendar` — Calendar views (by day, by week, raw)
- `/[courseid]/lab` — Lab views (by step, by lab, learning records)
- `/[courseid]/[studentid]` — Individual student calendar view
- `/[courseid]/assignments` — Moodle assignment data
- Every course route takes an optional reporting period, `?start=YYYY-MM-DD&end=YYYY-MM-DD` (inclusive, either bound optional), read and validated by `src/lib/dateRange.ts`; navigation, drill-down links and redirects keep it, and a malformed or reversed period is a 400

**Notes**:
- Runs with `ssr = false` — all rendering is client-side (Supabase client is browser-only)
- Uses AG Grid in legacy theme mode (`theme: "legacy"`) for compatibility with v35 Theming API
- Dev server runs on port 5176

---

## Services

### Supabase Realtime (Broadcast Channels)

**Purpose**: Real-time presence and live activity tracking

Real-time features use **Supabase Realtime Broadcast channels**, which are part of the existing Supabase project — no separate server or deployment is required.

#### Architecture

```
┌─────────────────────────────────────────────────────────┐
│              Supabase Realtime Broadcast                  │
│                                                           │
│  ┌──────────────────────────────────────────────────┐   │
│  │              Supabase Project                     │   │
│  │  ┌────────────────┐    ┌────────────────┐        │   │
│  │  │ Global Channel │    │ Course Channel │  × N   │   │
│  │  │ (all-course-   │    │ ({courseId})    │        │   │
│  │  │  access)       │    │                │        │   │
│  │  └───────┬────────┘    └───────┬────────┘        │   │
│  │          └──────────┬──────────┘                  │   │
│  │                     │                              │   │
│  │          Channel-based broadcasting               │   │
│  │          (one channel per course)                 │   │
│  └──────────────────────────────────────────────────┘   │
│                        ▲                                 │
│                        │                                 │
│               ┌────────┴────────┐                       │
│               │    Clients      │                       │
│               │   (Browsers)    │                       │
│               └─────────────────┘                       │
└─────────────────────────────────────────────────────────┘
```

#### Client Usage

Readers never join a course channel: a course channel delivers every student's page view to every other student, so its cost grows with the square of the class. While activity sharing is enabled, the reader stores each page view in `tutors-connect-latest`, updates its own activity locally, sends the page view to its own server (`POST /api/live/activity`), and reads the course online list from `tutors-connect-latest` (rows from the last 5 minutes) on entry and every 60 seconds while the tab is visible. The browser broadcasts nothing; the reader's server publishes to Tutors Live within a daily budget (below). Tutors Live's course page is the only subscriber to a course channel, and its landing page the only subscriber to the platform-wide feed, each only while mounted.

Every channel and broadcast goes through the Realtime port, `@tutors/realtime`, and the tab's one gateway in `@tutors/community` (`services/realtime.ts`). Only the Supabase adapter, `@tutors/realtime-supabase`, calls `.channel()`; `tests/architecture/realtime-boundary.test.ts` holds that line. The gateway keeps a tab within its budget (10 broadcasts a second, 3 joined channels), leaves a failing channel and rejoins it after a full-jitter exponential backoff (1 s doubling to 30 s), and counts what each topic sends, receives, drops and refuses. Topic names come from `topics`, so they change in one place.

```typescript
import { topics } from "@tutors/realtime";
import { realtime } from "./realtime.ts";

// Publish without joining: one HTTP request, delivered only to the topic's subscribers
realtime.publish(topics.courseActivity(courseId), "lo-event", loRecord);

// Join (Tutors Live only); the gateway shares the channel if this tab already joined it
const subscription = realtime.subscribe(topics.courseActivity(courseId), {
  events: ["lo-event"],
  onMessage: (event, payload) => {
    // Handle presence update
  }
});

subscription.send("lo-event", loRecord); // false while the link is degraded or the budget is spent
await subscription.close();
```

#### Tutors Live's daily budget

Supabase bills one Realtime message per send plus one per subscriber it is delivered to. The daily budget is 160k messages: 120k for Tutors Live, 30k for whiteboards and presence, 10k headroom. Live's share is enforced in the database by `operate/supabase/migrations/20261016_realtime_live_budget.sql`:

- Each Tutors Live tab calls `realtime_watch(topic, watcher)` when it opens the platform feed or a course page and every 60 seconds after; a watcher not heard from for 90 seconds no longer counts.
- For each page view, the reader's server (`src/apps/reader/src/routes/api/live/activity`, logic in `@tutors/community/services/live-activity.ts`) calls `realtime_claim_live_publish(course_id)`, which returns the topics to publish to and charges them (1 + watchers each) to today's `realtime_budget` row. Topics nobody watches cost nothing. From 70% of the day's budget only the course feed is published (the platform feed carries every course and costs most); from 90% nothing is, and Live reads stored activity from `tutors-connect-latest` every 60 seconds instead. If the claim fails (the migration not applied, the database unreachable) the server publishes nothing.
- The day is the UTC day. The server publishes each event as it arrives, with the public anon key; batching events over a few seconds needs state that outlives a request, which the reader's Netlify functions do not keep, so it waits for the reader to run as one long-lived server on OpenShift. Private topics, and with them a key Live tabs cannot share, follow in phase 4 (#477).

Operator steps, in order:

1. Apply the migration to the Supabase project (SQL editor, or `supabase db push`). Until it is applied the new reader publishes nothing to Live, and Live reads stored activity every 60 seconds.
2. Deploy the reader and Tutors Live. Readers still on the previous release keep broadcasting from the browser until they reload; Live accepts those events too.

Read today's spend, and change the budget or the thresholds:

```sql
select * from realtime_budget order by day desc limit 7;
select * from realtime_settings;
update realtime_settings set live_daily_budget = 150000;           -- messages a day for Live
update realtime_settings set slow_at = 0.7, pause_at = 0.9;        -- fractions of the budget
update realtime_settings set live_daily_budget = 0;                -- stop publishing to Live until raised again
```

#### Help requests

A signed-in student can say they are stuck, need a hint or need the lecturer from a lab step; an educator of the course (its published `enrollment.educators`) acknowledges, answers a hint or resolves. The domain, the use cases and the Supabase adapters are `@tutors/community/assistance` (`src/services/community/src/assistance`); the reader's server composes them in `src/apps/reader/src/lib/server/assistance.ts` behind three routes, which only the reader's own pages may call:

- `POST /api/assistance` takes `{ action, ... }` (`request`, `acknowledge`, `answer-hint`, `resolve`, `withdraw`) and runs it as the signed-in actor;
- `GET /api/assistance?courseId=` answers the course's queue, with waiting time and escalation from the clock, to an educator of the course only;
- `GET /api/assistance/mine?courseId=` answers the signed-in student's own live request.

The server reads a course's `tutors.json` only from its Netlify site (`https://<id>.netlify.app`, redirects not followed), so a course id cannot point it at another host; a private course (`auth` 1 or more with a whitelist) takes requests only from its whitelist and educators, and a course it cannot read takes none.

Requests live in `assistance_requests` (`operate/supabase/migrations/20261216001000_assistance_requests.sql`), with RLS on and no policy, so the reader's server reaches them with `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`; without it the routes answer 503. A learner has one live request per course (a partial unique index); a request still live after 4 hours withdraws itself when the queue is next read. After each change the server calls `realtime_claim_assistance_publish(course_id)` and, while a Live tab watches `topics.helpQueue(courseId)` and the day's budget is not paused, publishes `{ courseId, id, state }` there, charged to Live's budget like the activity feeds. The topic is readable with the public key, so the notice never names the student, the step or the kind; the queue itself comes from `GET /api/assistance`.

Operator steps: apply the migration, then set `PRIVATE_SUPABASE_SERVICE_ROLE_KEY` (Supabase, Settings, API) on the reader only, never as a `PUBLIC_` variable.

#### Learning insights

Tutors Time's Insights section (Struggle by step, Help response) and the Help and feedback panel on a student's page show an educator of the course read-only numbers over the help requests and lecturer annotations stored in a chosen day, 7 days or 30 days: the lab steps ranked by requests and waiting time, the time to acknowledge and to resolve per day and kind of help, and a student's requests raised, hints read and annotations received. The arithmetic, the read and the reader's answer are `@tutors/insights` (`src/services/insights`); the reader's server composes them in `src/apps/reader/src/lib/server/insights.ts` behind one route:

- `GET /api/insights?courseId=&span=day|week|month&day=YYYY-MM-DD[&learnerId=]` answers `{ period, insights }` or `{ period, progress }` to an educator of the course (its published `enrollment.educators`, in a course whose whitelist admits them), and `{ message, reason }` to anyone else. Tutors Time calls it from `PUBLIC_TIME_ORIGIN` with the reader's session (`credentials: "include"`); the reader answers that origin and its own, and refuses any other with 403.

The reads go through two views, never the tables, each with no free text (no student name, no hint, no annotation body). Both run as the caller (`security_invoker`) and are closed to `anon` and `authenticated`, so only the service-role client reads them:

| View | Rows of | Read by |
|------|---------|---------|
| `insights_help_requests` | `assistance_requests` | `@tutors/insights` (`supabaseInsightsRead`) |
| `insights_annotations` | `feedback_annotations` | `@tutors/insights` (`supabaseInsightsRead`) |

Each read names the course and a half-open period over an index that leads with both (`idx_assistance_requests_course_time`, `idx_feedback_annotations_course_time`), in pages of Supabase's 1000 rows. With fewer than 5 students with records in the period, and for a step or a kind of help on a day asked about by fewer than 5 students, only counts are shown, never a median or 90th percentile. A database without the views answers `not-ready`, and Time shows the insights pages empty with one message. Operator steps: apply `operate/supabase/migrations/20261216000300_insights_views.sql` after the help request and feedback migrations; the reader needs the same `PRIVATE_SUPABASE_SERVICE_ROLE_KEY`, and Tutors Time needs `PUBLIC_READER_ORIGIN` pointing at the reader. The session cookie reaches the reader only when Time and the reader are on the same site (for example `time.tutors.dev` and `tutors.dev`).

---

## Content Generation Pipeline

### End-to-End Flow

```
Author Creates Content
        │
        ├─ Markdown files (.md)
        ├─ YAML metadata (properties.yaml)
        ├─ Assets (images, PDFs, videos)
        └─ Folder structure
        │
        ▼
┌────────────────────────────────────────┐
│  tutors CLI                             │
│  $ npx tutors build                    │
│  $ npx tutors website                  │
└──────────────┬─────────────────────────┘
               │
               ▼
┌────────────────────────────────────────┐
│  Course Builder (@tutors/tutors-gen-lib)│
│  - Scan folders                         │
│  - Identify Lo types                    │
│  - Parse markdown frontmatter           │
└──────────────┬─────────────────────────┘
               │
               ▼
┌────────────────────────────────────────┐
│  Course Emitter                         │
│  - Generate tutors.json                 │
│  - OR generate HTML (tutors-lite)       │
└──────────────┬─────────────────────────┘
               │
               ▼
        json/ or html/
        (Deployable output)
        │
        ▼
┌────────────────────────────────────────┐
│  Deploy to CDN                          │
│  - Netlify, Vercel, GitHub Pages, etc.  │
└──────────────┬─────────────────────────┘
               │
               ▼
┌────────────────────────────────────────┐
│  Reader Application                     │
│  - Fetch tutors.json                    │
│  - Render course with UI components     │
└────────────────────────────────────────┘
```

### Generation Modes

**JSON Mode** (Default):

```bash
npx tutors build
```

Output: `json/tutors.json` + markdown files

**HTML Mode** (Tutors Lite):

```bash
npx tutors website
```

Output: `html/` folder with self-contained static site

### Folder Structure Convention

```
course-folder/
├── properties.yaml          # Course metadata
│   # title: Course Title
│   # summary: Course description
│   # icon: course-icon
│
├── topic-01/
│   ├── properties.yaml      # Topic metadata
│   ├── unit-1/              # Unit grouping
│   │   ├── book-a/          # Lab (folder = multi-step)
│   │   │   ├── book-a.md    # Lab overview
│   │   │   ├── 01.md        # Step 1
│   │   │   ├── 02.md        # Step 2
│   │   │   ├── img/         # Step images
│   │   │   └── archives/    # Downloadable archives
│   │   │
│   │   ├── talk-1.md        # Talk (single file)
│   │   ├── talk-1.pdf       # Talk PDF (optional)
│   │   │
│   │   ├── video-1.md       # Video (with video URL in frontmatter)
│   │   └── note-1.pdf       # Note (PDF document)
│   │
│   └── unit-2/
│       └── ...
│
└── topic-02/
    └── ...
```

### Markdown Frontmatter Examples

**Lab** (`book-a/book-a.md`):

```yaml
---
title: My Lab
summary: Interactive tutorial
icon: lab
---

# Lab Overview
This lab teaches...
```

**Talk** (`talk-1.md`):

```yaml
---
title: Introduction to TypeScript
summary: Learn TypeScript basics
icon: talk
pdf: talk-1.pdf
---

# Slide 1
Content...
```

**Video** (`video-1.md`):

```yaml
---
title: Demo Video
summary: Watch this demo
video: https://youtube.com/watch?v=...
---

Additional context...
```

---

## Reader Application Flow

### Course Loading Sequence

```
1. User navigates to /course/[courseid]
         │
         ▼
2. +page.ts (load function)
   await courseService.readCourse(courseid, fetch)
         │
         ▼
3. courseService.readCourse():
   - Fetch https://[courseUrl]/tutors.json
   - Parse JSON
   - Decorate tree with lo-tree.ts
   - Cache in courseService.courses Map
   - Update currentCourse rune
         │
         ▼
4. +page.svelte renders course
   - Uses currentCourse.value
   - Displays cards/panels via @tutors/ui-components
         │
         ▼
5. analyticsService.reportPageLoad()
   - Send event to Supabase
   - Broadcast presence via Supabase Realtime
```

### Lab Viewing Sequence

```
1. User clicks lab card
         │
         ▼
2. Navigate to /lab/[courseid]/[...labid]
         │
         ▼
3. +page.ts loads lab
   await courseService.readLab(course, labid, fetch)
         │
         ▼
4. courseService.readLab():
   - Create LiveLab instance
   - Fetch lab markdown files
   - Convert to HTML with markdownService
   - Cache in courseService.labs Map
         │
         ▼
5. +page.svelte renders Lab component
   - Displays steps with navigation
   - Current step from currentLabStepIndex rune
         │
         ▼
6. User navigates steps
   - lab.loadStep(stepIndex)
   - Updates currentLabStepIndex
   - Fetches step markdown if not cached
```

### Analytics & Presence Flow

```
User views page
      │
      ▼
analyticsService.reportPageLoad(lo)
      │
      ├─► Supabase (persistent analytics)
      │   - Insert learning_event row
      │   - Update user_session
      │
      └─► Supabase Realtime (broadcast channel)
          - Send presence message to channel
          - Other clients receive update
          - Live view shows current students
```

---

## Dependency Graph

### Package Dependencies

```
Applications (reader, catalogue, live, time)
        │
        ├─► @tutors/ui-components
        │   ├─► @tutors/ui-navigators
        │   │   ├─► @tutors/ui-primitives
        │   │   │   ├─► @tutors/themes
        │   │   │   ├─► @tutors/i18n
        │   │   │   └─► @tutors/tutors-model-lib
        │   │   │
        │   │   ├─► @tutors/connect
        │   │   │   ├─► @tutors/community
        │   │   │   ├─► @tutors/course
        │   │   │   └─► @tutors/runes
        │   │   │
        │   │   ├─► @tutors/themes
        │   │   ├─► @tutors/community
        │   │   ├─► @tutors/i18n
        │   │   ├─► @tutors/a11y
        │   │   ├─► @tutors/runes
        │   │   ├─► @tutors/course
        │   │   ├─► @tutors/logger
        │   │   └─► @tutors/tutors-model-lib
        │   │
        │   ├─► @tutors/ui-primitives
        │   │
        │   ├─► @tutors/community
        │   │   ├─► @tutors/course
        │   │   │   ├─► @tutors/runes
        │   │   │   │   └─► @tutors/tutors-model-lib
        │   │   │   ├─► @tutors/logger
        │   │   │   └─► @tutors/tutors-model-lib
        │   │   ├─► @tutors/runes
        │   │   └─► @tutors/logger
        │   │
        │   ├─► @tutors/themes
        │   │   ├─► @tutors/course
        │   │   ├─► @tutors/runes
        │   │   └─► @tutors/logger
        │   │
        │   ├─► @tutors/i18n
        │   │   ├─► @tutors/runes
        │   │   └─► @tutors/course
        │   │
        │   ├─► @tutors/a11y
        │   │   ├─► @tutors/runes
        │   │   └─► @tutors/course
        │   │
        │   └─► @tutors/tutors-model-lib
        │
        ├─► @tutors/ui-navigators
        │
        ├─► @tutors/ui-primitives
        │
        └─► @tutors/tutors-time-lib
```

### Dependency Layers (Bottom-Up)

**Layer 0** (Foundation - no dependencies):
- `@tutors/tutors-model-lib`
- `@tutors/tutors-time-lib`
- `@tutors/logger`

**Layer 1** (depends on foundation):
- `@tutors/runes` → model

**Layer 2** (depends on runes + foundation):
- `@tutors/course` → runes, runtime, logger, model
- `@tutors/a11y` → runes, course
- `@tutors/i18n` → runes, course

**Layer 3** (depends on course + lower):
- `@tutors/themes` → course, runes, logger, model
- `@tutors/community` → course, runes, logger, model

**Layer 4** (depends on community + lower):
- `@tutors/connect` → community, course, runes, model

**Layer 5** (UI):
- `@tutors/ui-primitives` → themes, i18n, model, runes, a11y, community
- `@tutors/ui-navigators` → ui-primitives, themes, i18n, a11y, runes, community, connect, course, logger, model
- `@tutors/ui-components` → ui-navigators, ui-primitives + all packages

**Layer 6** (applications):
- `reader`, `catalogue`, `live` → ui-primitives, ui-navigators, ui-components + other packages
- `time` → @tutors/tutors-time-lib, ag-grid-community, jheat.js, @supabase/supabase-js (standalone dashboard, does not consume Svelte UI packages)

---

## Data Flow

### State Management Flow

```
User Action (e.g., click lab card)
        │
        ▼
Event Handler in UI Component
        │
        ▼
Call Service Method
  courseService.readLab()
        │
        ▼
Service Updates State
  - Fetch data
  - Process data
  - Update rune: currentLo.value = lab
        │
        ▼
Reactive Components Re-render
  $effect(() => { ... })
        │
        ▼
UI Updates
```

### Data Sources

**Static JSON (CDN)**:
- Course structure (`tutors.json`)
- Markdown content
- Images, PDFs, videos

**Supabase (Database)**:
- Learning events
- User sessions
- Course catalogue
- Analytics data

**Supabase Realtime (Broadcast)**:
- Real-time presence
- Live student count
- Current page views

**Better Auth (OAuth)**:
- User authentication
- Session tokens

---

## Development Workflow

### Initial Setup

```bash
# Clone repository
cd /path/to/tutors-mono-repo

# Install dependencies
pnpm install

# Start reader app
cd src/apps/reader
pnpm dev
# Runs on http://localhost:5173
```

### Environment Configuration

**Anonymous Mode** (no backend):

```bash
# .env (repository root)
PUBLIC_ANON_MODE=TRUE
```

**Full Mode** (with services):

```bash
# .env (repository root)
PUBLIC_SUPABASE_URL=https://xxx.supabase.co
PUBLIC_SUPABASE_ANON_KEY=xxx
PRIVATE_AUTH_GITHUB_ID=xxx
PRIVATE_AUTH_GITHUB_SECRET=xxx
PRIVATE_AUTH_SECRET=xxx
```

### Development Scripts

**Root**:

```bash
pnpm dev       # Run reader app
pnpm build     # Build reader app
```

**Per App**:

```bash
pnpm --filter tutors-reader dev
pnpm --filter tutors-catalogue dev
pnpm --filter tutors-live dev
pnpm --filter tutors-time dev
```

**Per Package**:

```bash
pnpm --filter @tutors/course check
```

### Adding New Packages

```bash
# Create package directory
mkdir -p src/services/my-package/src   # the area it belongs in: course, platform, services or ui

# Create package.json
cat > src/services/my-package/package.json << EOF
{
  "name": "@tutors/my-package",
  "version": "0.0.1",
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  },
  "dependencies": {
    "@tutors/tutors-model-lib": "workspace:*"
  }
}
EOF

# Install dependencies
pnpm install
```

### Hot Module Replacement (HMR)

Vite provides instant updates:

- Svelte components reload on change
- CSS updates without page refresh
- Service changes trigger re-import

### Type Checking

```bash
# Check all packages
pnpm -r check

# Check specific app
cd src/apps/reader
pnpm check
```

---

## Deployment Strategy

### Course tools publishing

Publishing a final GitHub Release runs `npm-publish.yml`: the `tutors` npm package with provenance, then the JSR
forwarding packages in `tools/jsr-forward`. See [Publishing the course tools](#publishing-the-course-tools).

### Application Deployment

**Reader App** (Netlify/Vercel):

```bash
cd src/apps/reader
pnpm build
# Outputs to build/
```

**Build Configuration** (`vite.config.ts`):

Every app builds on the shared helpers in `@tutors/app-config` (`src/platform/app-config`) and overrides only what is unique to it:

```javascript
// vite.config.ts
import { createViteConfig } from "@tutors/app-config/vite";
export default createViteConfig(import.meta.url /*, { ...vite overrides } */);
```

`createViteConfig` reads `.env` from the repo root, sets `APP_VERSION` from the app's `package.json`, adds the Tailwind and SvelteKit plugins, and bundles every `@tutors/*` package into the server build (`ssr.noExternal`). It supplies the plugin options from `createSvelteKitOptions` in `@tutors/app-config/svelte`: `adapter-auto` (detects Netlify, Vercel, Cloudflare) by default, or `adapter-node` when `SVELTEKIT_ADAPTER=node`, which is what the container image sets. The shared options also read `.env` from the repo root and, when the build has a `GIT_SHA`, name the SvelteKit build after a hash of it so two builds of one commit are identical. Vite overrides are the helper's second argument; flattened SvelteKit option overrides are its third argument.

**Environment Variables** (production):

Set in Netlify/Vercel dashboard:

```
PUBLIC_SUPABASE_URL
PUBLIC_SUPABASE_ANON_KEY
PRIVATE_AUTH_GITHUB_ID
PRIVATE_AUTH_GITHUB_SECRET
PRIVATE_AUTH_SECRET
PUBLIC_PDF_KEY
```

### Course Deployment

After generating course:

```bash
# Generate course
cd /path/to/course-source
npx tutors build

# Deploy json/ folder
cd json
netlify deploy --prod
# Or any static host: Vercel, GitHub Pages, etc.
```

---

## Contributing Guidelines

### Getting Started

1. **Fork the repository**
2. **Clone your fork**
3. **Create a feature branch** from `development`
4. **Make your changes**
5. **Test locally**
6. **Submit a Pull Request** to `development`

### Branch Strategy (GitFlow)

- `main` - Production releases
- `development` - Integration branch
- `feature/*` - Feature branches
- `fix/*` - Bug fix branches

### Commit Message Convention

```
Add: New feature or package
Update: Enhancement to existing code
Fix: Bug fix
Refactor: Code restructuring
Docs: Documentation changes
Style: Code formatting
Test: Add or update tests
```

### Code Quality

**Type Safety**:

```bash
pnpm -r check
```

**Linting** (if configured):

```bash
pnpm lint
```

**Formatting** (if configured):

```bash
pnpm format
```

### Pull Request Checklist

- [ ] Branch from `development`
- [ ] Code follows existing patterns
- [ ] No TypeScript errors
- [ ] Changes tested locally
- [ ] Dependencies updated if needed
- [ ] Documentation updated
- [ ] Commit messages are clear
- [ ] PR description explains changes

---

## Appendix

### Glossary

- **Lo (Learning Object)**: Atomic unit of content
- **JSR**: JavaScript Registry, where the course tools were published before issue #640; only forwarding packages remain
- **Rune**: Svelte 5 reactive primitive ($state, $derived, $effect)
- **SSR**: Server-Side Rendering
- **CSR**: Client-Side Rendering
- **Supabase Realtime**: Real-time broadcast channel platform (part of Supabase)
- **Tutors Connect**: Authentication system
- **Tutors Time**: Analytics and time tracking (app at `src/apps/time`, library at `src/services/time`)

### Useful Links

- **Live Platform**: [https://tutors.dev](https://tutors.dev)
- **Reference Manual**: [https://tutors-reference-manual.netlify.app](https://tutors-reference-manual.netlify.app)
- **JSR Registry**: [https://jsr.io/@tutors](https://jsr.io/@tutors)
- **Supabase Realtime**: [https://supabase.com/docs/guides/realtime](https://supabase.com/docs/guides/realtime)

### Version History

- **1.0.0** (July 2026): Initial monorepo migration

---

## License

This project is licensed under the **MIT License**. See LICENSE file for details.

---

**Last Updated**: July 2026  
**Maintainer**: Tutors SDK Team  
**Contributors**: See repository contributors

For questions about this architecture, please open an issue on GitHub.
