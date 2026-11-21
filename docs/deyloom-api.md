# DeyloomUI (@deyloom/react) — API cheat sheet

Verified against `@deyloom/react@0.1.0` (source: `D:\Projects\DynUI\packages\react\src`; the vendored copy in `MyBlog/vendor/deyloom-react` has the same exports). React 19 only; published entries carry `"use client"`.

## 1. Imports

```tsx
import { Button, DeyloomProvider, TooltipProvider } from "@deyloom/react";
import "@deyloom/react/styles.css";     // required once at app root (layers + tokens + base + components)
// import "@deyloom/react/tokens.css";  // optional: --dl-* CSS variables only, no component CSS
```

`@deyloom/react/motion` also exists (`springs, tweens, durations, scales, distances, stagger, easings, defaultTransition` plus the variants `fadeScale, overlayPanel, sheetPanel, backdrop, popoverPanel, listItem, toastItem, toastStackItem, revealRow`); all of it is re-exported from the root too.

## 2. Provider setup

```tsx
<DeyloomProvider storageKey="deyloom-theme" accent="oklch(0.62 0.12 250)">
  <TooltipProvider delayDuration={300}>
    <App />
  </TooltipProvider>
</DeyloomProvider>
```

`DeyloomProvider` props (`DeyloomProviderProps`):

| prop | type | default |
|---|---|---|
| `children` | `React.ReactNode` | — |
| `theme` | `DeyloomTheme` = `"light" \| "dark" \| "system"` | controlled; omit for internal state |
| `defaultTheme` | `DeyloomTheme` | `"system"` |
| `onThemeChange` | `(theme: DeyloomTheme) => void` | — |
| `storageKey` | `string` | — (localStorage read on mount; motion stored at `` `${storageKey}-motion` ``) |
| `accent` | `string` (any CSS color) | — (sets `--dl-color-accent` inline on `<html>`; derived shades follow via `color-mix`) |
| `reducedMotion` | `"user" \| "always" \| "never"` | controlled; omit for internal state |
| `defaultReducedMotion` | `"user" \| "always" \| "never"` | `"user"` |
| `onReducedMotionChange` | `(value: DeyloomReducedMotion) => void` | — |
| `features` | LazyMotion features | `domAnimation` (pass `domMax` from `motion/react` only for layout/drag) |
| `dir` | `"ltr" \| "rtl"` | `"ltr"` |
| `portalContainer` | `HTMLElement \| null` | `undefined` → `document.body` for every overlay |
| `transition` | Motion `Transition` | `springs.soft` (via `MotionConfig`) |

Side effects while mounted: sets `data-dl-theme="light"|"dark"` on `document.documentElement` (attribute removed when `"system"`), sets `data-dl-motion="reduced"` when reduced motion resolves to `"always"`, and writes `--dl-color-accent` on `<html>`.

Hooks:

```tsx
const { theme, resolvedTheme, setTheme, reducedMotion, setReducedMotion, portalContainer } = useDeyloom();
const { theme, resolvedTheme, setTheme } = useDeyloomTheme();   // narrow subset (UseDeyloomThemeResult)
const reduced: boolean = useDeyloomReducedMotion();             // "always" → true, "never" → false, "user" → OS pref
const host = useDeyloomPortalContainer();                       // HTMLElement | null | undefined
```

Required wrappers / notes:

- Wrap the app once in `DeyloomProvider`. Components still render outside it, but Motion features are not loaded (no animations; one dev warning via `warnOnce`).
- `TooltipProvider` is required around any `Tooltip` (Radix contract). Default `delayDuration={300}`.
- The provider uses `<LazyMotion features={…} strict>`, so for your own motion inside it use `m.div` / `m.span` from `"motion/react"` — not `motion.div`, which `strict` rejects.

## 3. Components

### Button
`Button` — `variant: "solid" | "soft" | "outline" | "ghost" | "link"` (`"solid"`), `tone: "accent" | "neutral" | "danger"` (`"accent"`), `size: "sm" | "md" | "lg"` (`"md"`), `loading?: boolean` (`false`; spinner + `aria-busy` + blocked click), `startIcon?`, `endIcon?`, `asChild?: boolean` (`false`). All motion-button props pass through (`onClick`, `disabled`, `className`, `ref`); `type` defaults to `"button"`.
```tsx
<Button variant="soft" size="sm" startIcon={<DeyloomIcons.PlusIcon />} onClick={save}>
  保存
</Button>
```

### IconButton
`IconButton` — icon-only `Button`. `label: string` is **required** (accessible name); `children` is the glyph. Inherits `variant` (`"ghost"` default here), `tone` (`"neutral"` default here), `size`.
```tsx
<IconButton label="关闭" variant="outline" onClick={close}><DeyloomIcons.XIcon /></IconButton>
```

### Card
`Card` (`interactive?: boolean` = `false`, hover lift/tap only when `onClick`/`role="button"`; `elevation?: 1 | 2 | 3` = `1`) plus `CardHeader`, `CardTitle` (`h3`), `CardDescription` (`p`), `CardContent`, `CardFooter`.
```tsx
<Card elevation={2} interactive onClick={openPost}>
  <CardHeader><CardTitle>标题</CardTitle><CardDescription>副标题</CardDescription></CardHeader>
  <CardContent>正文</CardContent>
  <CardFooter><Button size="sm">查看</Button></CardFooter>
</Card>
```

### Badge
`Badge` — `variant: "solid" | "soft" | "outline"` (`"soft"`), `tone: "accent" | "neutral" | "danger" | "success" | "warning"` (`"neutral"`), `size: "sm" | "md"` (`"md"`), `dot?: boolean` (`false`).
```tsx
<Badge tone="success" dot>已发布</Badge>
```

### Field
`Field` — composition shell; wires its child control automatically. `label?`, `hint?`, `error?` (any error switches `data-invalid`, `role="alert"` row), `required?` (`false`), `disabled?` (`false`), `htmlFor?`, `id?`. `Input`/`Textarea`/`Checkbox`/`Switch`/`SelectTrigger`/`RadioGroup`/`Slider` read `useFieldContext()` for `id`, `aria-describedby`, `aria-invalid`, `required`, `disabled`.
```tsx
<Field label="邮箱" hint="用于接收构建通知。" error={errors.email} required>
  <Input type="email" placeholder="you@example.com" />
</Field>
```

### Input
`Input` — `size: "sm" | "md" | "lg"` (`"md"`), `invalid?: boolean` (defaults to Field state), `startIcon?`, `endIcon?`, `containerClassName?` (wrapper; `className` styles the native input). Native input props pass through.
```tsx
<Input size="sm" placeholder="搜索" startIcon={<DeyloomIcons.SearchIcon />} />
```

### Textarea
`Textarea` — `size: "sm" | "md" | "lg"` (`"md"`), `invalid?`, `autoResize?: boolean` (`false`), `minRows?: number` (`3`), `maxRows?: number`.
```tsx
<Textarea autoResize minRows={2} maxRows={6} placeholder="补充说明" />
```

### Checkbox
`Checkbox` — Radix tri-state. `checked` / `defaultChecked`: `boolean | "indeterminate"`; `onCheckedChange: (checked: boolean | "indeterminate") => void`; `indeterminate?: boolean` (`false`, forces mixed); `label?` (clickable + accessible name); `size: "sm" | "md" | "lg"` (`"md"`); `invalid?`.
```tsx
<Checkbox checked={checked} onCheckedChange={(next) => setChecked(next === true)} label="订阅更新" />
```

### Switch
`Switch` — `checked?`, `defaultChecked` (`false`), `onCheckedChange: (checked: boolean) => void`, `size: "sm" | "md"` (`"md"`), `invalid?`. No `label` prop: use `<Field label=…>` or `aria-label`.
```tsx
<Switch defaultChecked aria-label="深色模式" onCheckedChange={setDark} />
```

### Select
`Select` — Root; `open` / `defaultOpen` (`false`) / `onOpenChange` are first-class (the wrapper keeps the panel mounted through its exit animation), plus `value` / `defaultValue` / `onValueChange`. Composition: `SelectTrigger` (`size: "sm" | "md" | "lg"` = `"md"`, `invalid?`), `SelectValue` (takes `placeholder`), `SelectContent` (portalled; `position="popper"`, `sideOffset={6}` by default), `SelectItem` (`value` required), `SelectGroup`, `SelectLabel`, `SelectSeparator`.
```tsx
<Select defaultValue="hkg" onValueChange={setRegion}>
  <SelectTrigger aria-label="部署区域"><SelectValue placeholder="选择区域" /></SelectTrigger>
  <SelectContent>
    <SelectGroup>
      <SelectLabel>亚太</SelectLabel>
      <SelectItem value="hkg">香港</SelectItem>
      <SelectItem value="sin">新加坡</SelectItem>
    </SelectGroup>
    <SelectSeparator />
    <SelectItem value="fra">法兰克福</SelectItem>
  </SelectContent>
</Select>
```

### SegmentedControl
`SegmentedControl` — `items: { value: string; label: React.ReactNode; icon?: React.ReactNode; disabled?: boolean }[]`; `value?`, `defaultValue?`, `onValueChange?: (value: string) => void`; `size: "sm" | "md"` (`"md"`); `disabled` (`false`, whole group); `aria-label` / `aria-labelledby` / `aria-describedby`. Rendered as `role="radiogroup"` with roving focus; uncontrolled when `value` is omitted.
```tsx
<SegmentedControl
  aria-label="视图"
  items={[{ value: "grid", label: "网格" }, { value: "list", label: "列表" }]}
  value={view}
  onValueChange={setView}
/>
```

### Tabs
`Tabs` — Radix Tabs Root props: `value` / `defaultValue` / `onValueChange`, `orientation: "horizontal" | "vertical"` (`"horizontal"`). Composition: `TabsList`, `TabsTrigger` (`value` required, no `asChild`), `TabsContent` (`value` required). Only the active panel is mounted; the container animates its height between panels.
```tsx
<Tabs defaultValue="overview">
  <TabsList>
    <TabsTrigger value="overview">概览</TabsTrigger>
    <TabsTrigger value="activity">活动</TabsTrigger>
  </TabsList>
  <TabsContent value="overview">概览内容</TabsContent>
  <TabsContent value="activity">活动内容</TabsContent>
</Tabs>
```

### Dialog
`Dialog` — `open?` / `defaultOpen` (`false`) / `onOpenChange?` / `modal?` (Radix modal, defaults `true`). Composition: `DialogTrigger` (Radix Trigger, use `asChild`), `DialogContent` (portalled; `size: "sm" | "md" | "lg"` = `"md"`, `showCloseButton` = `true`, `closeLabel` = `"Close"`), `DialogTitle` (`visuallyHidden?: boolean`), `DialogDescription`, `DialogClose` (Radix Close, `asChild`), `DialogCloseButton` (`label` = `"Close"`; the standard × button).
```tsx
// uncontrolled + trigger
<Dialog>
  <DialogTrigger asChild><Button>打开</Button></DialogTrigger>
  <DialogContent>
    <DialogTitle>发布版本</DialogTitle>
    <DialogDescription>发布后协作者会收到通知。</DialogDescription>
    <DialogClose asChild><Button variant="soft">关闭</Button></DialogClose>
  </DialogContent>
</Dialog>

// controlled from your own state
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent showCloseButton={false}>
    <DialogTitle>受控对话框</DialogTitle>
  </DialogContent>
</Dialog>
```

### AlertDialog
`AlertDialog` — `open?` / `defaultOpen` (`false`) / `onOpenChange?`; no `modal` prop, no close button, outside-click does not close. Composition: `AlertDialogTrigger`, `AlertDialogContent`, `AlertDialogTitle` (required for the accessible name; a dev warning fires if missing), `AlertDialogDescription`, `AlertDialogAction` (`tone: "danger" | "accent"` = `"danger"`; closes on click because it wraps Radix Action), `AlertDialogCancel`.
```tsx
<AlertDialog>
  <AlertDialogTrigger asChild><Button variant="outline" tone="danger">删除</Button></AlertDialogTrigger>
  <AlertDialogContent>
    <AlertDialogTitle>删除项目？</AlertDialogTitle>
    <AlertDialogDescription>此操作无法撤销。</AlertDialogDescription>
    <AlertDialogCancel>取消</AlertDialogCancel>
    <AlertDialogAction onClick={remove}>删除</AlertDialogAction>
  </AlertDialogContent>
</AlertDialog>
```
Async actions: **not built in** (`AlertDialogAction` has no `loading`/async prop). Radix closes the dialog as soon as Action is clicked; for async work drive `open` yourself and call `event.preventDefault()` in `onClick`, then close when the promise settles (verify pattern in your app).

### Drawer
`Drawer` — `open?` / `defaultOpen` (`false`) / `onOpenChange?` / `modal?` (default true). Composition: `DrawerTrigger` / `DrawerClose` (Radix Dialog Trigger/Close), `DrawerContent` (`side: "right" | "left" | "bottom"` = `"right"`; portalled), `DrawerTitle` (`visuallyHidden?`), `DrawerDescription`. No drag-to-dismiss and no `"top"` side.
```tsx
<Drawer open={navOpen} onOpenChange={setNavOpen}>
  <DrawerContent side="left">
    <DrawerTitle className="dl-visually-hidden">目录</DrawerTitle>
    <DrawerClose asChild><IconButton label="关闭"><DeyloomIcons.XIcon /></IconButton></DrawerClose>
  </DrawerContent>
</Drawer>
```

### Tooltip
Requires `TooltipProvider`. `Tooltip` — Radix Root props incl. `open` / `defaultOpen` / `onOpenChange`; `TooltipTrigger` — `asChild?` (default renders a sm outline neutral `Button`); `TooltipContent` — `sideOffset` (`6`), `side` / `align` etc. (Radix), arrow is built in.
```tsx
<Tooltip>
  <TooltipTrigger asChild><IconButton label="收藏">★</IconButton></TooltipTrigger>
  <TooltipContent side="top">收藏到书签</TooltipContent>
</Tooltip>
```

### Popover
`Popover` — Root `open` / `defaultOpen` / `onOpenChange`; `PopoverTrigger` — `asChild?` (default renders an outline neutral `Button`); `PopoverContent` — `sideOffset` (`8`), `side` / `align`; `PopoverHeader`, `PopoverTitle` (`h2`), `PopoverClose` (`label` defaults to `"关闭"`).
```tsx
<Popover>
  <PopoverTrigger>筛选条件</PopoverTrigger>
  <PopoverContent align="start">
    <PopoverHeader><PopoverTitle>筛选</PopoverTitle><PopoverClose /></PopoverHeader>
    最近 7 天内有更新的项目。
  </PopoverContent>
</Popover>
```

### DropdownMenu
`DropdownMenu` — Root `open` / `defaultOpen` / `onOpenChange`; `DropdownMenuTrigger` (`asChild?`, defaults to an outline `Button`); `DropdownMenuContent` (`sideOffset` = `6`, `align`); `DropdownMenuItem` (`inset?: boolean` = `false`), `DropdownMenuCheckboxItem` (`checked` + `onCheckedChange`, `inset?`), `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuShortcut`.
```tsx
<DropdownMenu>
  <DropdownMenuTrigger>文件操作</DropdownMenuTrigger>
  <DropdownMenuContent>
    <DropdownMenuLabel>文件</DropdownMenuLabel>
    <DropdownMenuItem>重命名</DropdownMenuItem>
    <DropdownMenuItem inset>下载 <DropdownMenuShortcut>⌘D</DropdownMenuShortcut></DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem disabled>删除</DropdownMenuItem>
  </DropdownMenuContent>
</DropdownMenu>
```

### ScrollArea
`ScrollArea` — `orientation: "vertical" | "horizontal" | "both"` (`"vertical"`), `maxHeight?: number | string` (number = px), `type: "auto" | "always" | "scroll" | "hover"` (`"hover"`), `label?` (names the focusable viewport), `viewportClassName?`, `viewportProps?`.
```tsx
<ScrollArea label="发布记录" maxHeight={220}>
  <ul>{rows.map((row) => <li key={row}>{row}</li>)}</ul>
</ScrollArea>
```

### Accordion
`Accordion` — Radix Root: `type: "single" | "multiple"` **required**, `collapsible?`, `defaultValue` (`string` / `string[]`), `value` / `onValueChange`, `disabled?`. Composition: `AccordionItem` (`value` required), `AccordionTrigger` (renders its own header, no `AccordionHeader` export), `AccordionContent`.
```tsx
<Accordion type="single" collapsible defaultValue="q1">
  <AccordionItem value="q1">
    <AccordionTrigger>需要多久？</AccordionTrigger>
    <AccordionContent>通常 2–3 个工作日。</AccordionContent>
  </AccordionItem>
</Accordion>
```

### Avatar
`Avatar` (`size: "xs" | "sm" | "md" | "lg"` = `"md"`) + `AvatarImage` (fades in when loaded), `AvatarFallback` (`name?` derives initials; falls back to `"?"`), `AvatarGroup` (`max?: number`, `size` = `"md"`; extra avatars collapse into a `+N` chip).
```tsx
<AvatarGroup max={3}>
  <Avatar size="sm">
    <AvatarImage src={user.avatar} alt={user.name} />
    <AvatarFallback name={user.name} />
  </Avatar>
</AvatarGroup>
```

### Skeleton
`Skeleton` — `variant: "text" | "rect" | "circle"` (`"text"`), `width?` / `height?` (`number | string`; numbers = px), `lines?` (`1`, `text` only; last line is 60% wide). Always `aria-hidden`; put `aria-busy` on the container.
```tsx
<div aria-busy="true"><Skeleton variant="text" lines={3} height={12} /></div>
```

### Progress
`Progress` — `value?: number` (omit for indeterminate; clamped to `0…max`), `max` (`100`), `size: "sm" | "md" | "lg"` (`"md"`), `tone: "accent" | "success" | "danger" | "neutral"` (`"accent"`), `label?`, `showValue?` (`false`).
```tsx
<Progress value={64} label="上传进度" showValue />
<Progress label="正在连接…" />
```

### Separator
`Separator` — `orientation: "horizontal" | "vertical"` (`"horizontal"`), `decorative?: boolean` (`true`; hidden from the a11y tree).
```tsx
<Separator />
```

### SpotlightCard
`SpotlightCard` — pointer-following radial light. `radius?: number` (`320`, px). Accepts `div` props (`className`, `style`). Automatically inert on coarse pointers and under reduced motion.
```tsx
<SpotlightCard radius={280}>…</SpotlightCard>
```

### BorderBeam
`BorderBeam` — rotating 1px border light. `duration?: number` (`6`, seconds per turn), `size?: number` (`40`, lit arc 1–100), `color?: string` (defaults to `--dl-color-accent`), `className?`, `style?`.
```tsx
<BorderBeam duration={8} size={30}>…</BorderBeam>
```

### Marquee
`Marquee` — `speed?: number` (`60`, px/s), `direction: "left" | "right"` (`"left"`), `pauseOnHover?: boolean` (`true`), `fade?: boolean` (`false`), `gap?: number | string` (number = px; default `var(--dl-space-8)`).
```tsx
<Marquee speed={40} fade>{tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}</Marquee>
```

### NumberFlow
`NumberFlow` — digit-slot number. `value: number` (required), `format?: Intl.NumberFormatOptions`, `locale?: string` (runtime default), `prefix?: string`, `suffix?: string`. Only changed digit slots animate; symbols/separators are static; exposed once to AT as `role="img"` + `aria-label`.
```tsx
<NumberFlow value={12800} locale="zh-CN" format={{ style: "currency", currency: "CNY" }} />
```

### StaggerList
`StaggerList<T>` — generic staggered list. `items: readonly T[]`, `getKey: (item: T) => React.Key`, `renderItem: (item: T, index: number) => React.ReactNode`, `stagger?: "tight" | "base" | "loose"` (`"base"`), `as?: "ul" | "div"` (`"ul"`). Delays switch off above 24 items and under reduced motion.
```tsx
<StaggerList
  items={posts}
  getKey={(post) => post.id}
  renderItem={(post) => <Card>{post.title}</Card>}
/>
```

### Toaster + toast()
Mount one `<Toaster />` near the root. Props: `position: "top-right" | "top-left" | "top-center" | "bottom-right" | "bottom-left" | "bottom-center"` (`"bottom-right"`), `duration` (`4500` ms), `max` (`5`), `closeButton` (`false`), `closeLabel` (`"Close"`), `label` (`"Notifications"`). Imperative API: `toast({ title, description?, variant?, duration?, action? })` returns an id; `toast.dismiss(id)` removes one, `toast.dismiss()` clears all. `variant: "default" | "success" | "danger"` (`"default"`); `action: { label, onClick }`. No promise/loading API.
```tsx
<Toaster position="bottom-right" closeButton />

const id = toast({
  title: "已保存",
  description: "改动已同步。",
  variant: "success",
  action: { label: "撤销", onClick: undoLastSave },
});
toast.dismiss(id); // or toast.dismiss() to clear all
```

### DeyloomIcons
Namespace export of the inline 16px `currentColor` glyphs used by the library: `ChevronDownIcon`, `ChevronRightIcon`, `CheckIcon`, `MinusIcon`, `XIcon`, `DotIcon`, `ArrowRightIcon`, `PlusIcon`, `SearchIcon`, `WarningIcon`, `InfoIcon`, `CheckCircleIcon`, `SpinnerIcon`, `GripIcon`.
```tsx
<Button startIcon={<DeyloomIcons.ArrowRightIcon />}>继续</Button>
```

### Also exported (not detailed here)
`RadioGroup` / `RadioGroupItem`, `Slider`, `Toggle` / `ToggleGroup`, `HoverCard` / `HoverCardTrigger` / `HoverCardContent` follow the same Radix-composition pattern (exact props in the DeyloomUI source under `packages/react/src/components/form/*` and `navigation/hover-card`; verify before use — e.g. `Slider` takes `value: number[]` and `onValueChange: (value: number[]) => void`). `DeyloomContext`, `useFieldContext`, and the `Deyloom*` prop/type exports also exist.

## 4. Gotchas / conventions

- **Class naming**: every class is `dl-*`, BEM-ish (`dl-card__header`, `dl-tabs__trigger--…`). State is expressed with `data-*` attributes (`data-variant`, `data-tone`, `data-size`, `data-invalid`, `data-disabled`, Radix `data-state`), so style overrides can target attributes instead of fighting specificity. Utility classes you can reuse: `dl-focusable`, `dl-scrollbar`, `dl-anim-loop`, `dl-visually-hidden`, `dl-truncate`, `dl-surface` / `dl-surface-raised` / `dl-surface-sunken`. Everything is inside `@layer dl.*`, so unlayered app CSS wins.
- **Theme switching**: the provider toggles `data-dl-theme` on `<html>`; `"system"` removes it and CSS follows `prefers-color-scheme`. Any ancestor can carry `data-dl-theme="light"|"dark"` for a local scope. Tokens are declared on `:root`, so overlays portalled to `document.body` inherit the page theme (not a scoped subtree theme) — pass a `portalContainer` inside that scope if you need local theming in portals.
- **Controlled theme pattern**: pass `theme` + `onThemeChange` (and optionally `reducedMotion` + `onReducedMotionChange`) and keep the value in your own store. `defaultTheme` / `defaultReducedMotion` are only initial values for the uncontrolled case; with `storageKey` the provider persists on `setTheme` even when controlled. For no-flash SSR, add a pre-paint inline script that reads `localStorage.getItem(storageKey)` and sets `data-dl-theme` before hydration.
- **Dialog/Drawer/Tooltip/Popover/DropdownMenu open state**: both models work — the wrappers accept `open` / `defaultOpen` / `onOpenChange` (fully controllable) *and* Radix `…Trigger` children (`asChild` recommended). Content is only mounted while open; `forceMount` is omitted from the content prop types, so don't pass it.
- **Radix trigger defaults**: `TooltipTrigger`, `PopoverTrigger`, `DropdownMenuTrigger` render their own `Button` when `asChild` is omitted; `DialogTrigger`, `DrawerTrigger`, `AlertDialogTrigger`, `DialogClose` and `DrawerClose` are unstyled Radix triggers/closes — use `asChild` (or accept the native button). `AlertDialogAction` / `AlertDialogCancel` already render styled `Button`s.
- **`button` icons**: use `startIcon` / `endIcon` (decorative, `aria-hidden`) rather than putting icons in `children`. With `asChild` the icon props are ignored — the child element receives the button styles and its own content.
- **`Input` class names**: `className` styles the native `<input>`; use `containerClassName` for the wrapper. Same split idea on `Textarea` (no wrapper) and `ScrollArea` (`viewportClassName` / `viewportProps`).
- **`Field` wiring**: controls inside `Field` auto-receive `id`, `aria-describedby`, `aria-invalid`, `required`, `disabled`. Custom controls can call the exported `useFieldContext()`. The error prop is `error` (not `errorMessage`); providing it is what sets invalid state.
- **Label props differ by control**: `Checkbox` has `label`, `IconButton` requires `label`, but `Switch` and `Input` have **no** label prop — wrap in `Field` or pass `aria-label`.
- **AlertDialog async**: `AlertDialogAction` closes immediately (Radix Action). There is no built-in async/loading handling; control `open` manually and `preventDefault()` the click if you need to await (keep the promise logic in your app).
- **Select specifics**: `size` lives on `SelectTrigger`, not `Select`; `placeholder` lives on `SelectValue`; the root's `open`/`onOpenChange` are first-class; content is always portalled (`position="popper"` default, `sideOffset` 6).
- **Tabs specifics**: panel content is unmounted when inactive (no exit animation / no state preserved). `TabsTrigger` has no `asChild`.
- **Sizes without extra variants**: `Drawer` has no `"top"` side; `Toaster`/`toast` has no `"warning"`/`"info"` variant (only default/success/danger); `Badge` adds success/warning tones instead.
- **Chinese a11y defaults**: `PopoverClose` label defaults to `"关闭"`; `AvatarGroup`'s overflow chip hardcodes `aria-label="还有 N 个头像"` (not configurable — verify if this matters for an English UI). Override `PopoverClose label` where possible.
- **Portal container**: overlays portal to `document.body` unless the provider gets `portalContainer` (e.g. shadow DOM, a custom stacking context, or a scoped theme). Pass it once on the provider rather than per-overlay.
- **Motion**: provider ships `domAnimation` + `LazyMotion strict`; custom animation should use `m.*`, and layout/drag work needs `features={domMax}` imported from `motion/react`. `reducedMotion="always"` sets `data-dl-motion="reduced"` and CSS stops looping animations (`dl-anim-loop`) while MotionConfig stops springs.
- **SSR/client**: package entries are `"use client"`; theme attributes and portal rendering happen in effects/handlers, so overlays and the toast store are safe with SSR but only render on the client. `toast()` can be called from any client-side event handler; it is module state, not tied to a React tree.
- **Browser baseline**: `@layer`, `oklch`, and `color-mix` are required (Chrome/Edge ≥120, Safari ≥17.4, Firefox ≥121). Only import `@deyloom/react/styles.css` once; components never import CSS themselves.
