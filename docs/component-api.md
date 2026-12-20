# Component API Reference

This reference documents the reusable shared components in `frontend/components/`. Import components from their module or the existing barrel exports rather than reaching into implementation files.

## Buttons

### `Button`

Source: `frontend/components/ui/button.tsx`

Props:

| Prop         | Type                                                              | Default   | Description                                                                  |
| ------------ | ----------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `variant`    | `default \| destructive \| outline \| secondary \| ghost \| link` | `default` | Visual style                                                                 |
| `size`       | `default \| sm \| lg`                                             | `default` | Height and horizontal padding                                                |
| `asChild`    | `boolean`                                                         | `false`   | Render the child element instead of a native button                          |
| Native props | `React.ButtonHTMLAttributes<HTMLButtonElement>`                   | -         | Supports `disabled`, `onClick`, `type`, `aria-*`, and standard button events |

```tsx
<Button type="button" variant="outline" size="sm" onClick={handleEdit}>
  Edit
</Button>
```

## Inputs

### `Input`

Source: `frontend/components/ui/input.tsx`

Accepts all `React.InputHTMLAttributes<HTMLInputElement>` props, including `name`, `value`, `defaultValue`, `type`, `placeholder`, `disabled`, `required`, `onChange`, and `aria-*`.

```tsx
<Input
  name="email"
  type="email"
  placeholder="you@example.com"
  required
  onChange={(event) => setEmail(event.target.value)}
/>
```

## Dialogs

The `frontend/components/ui/Dialog.tsx` module exports `Modal`, `AlertDialog`, `ConfirmDialog`, and `Drawer`.

| Component       | Purpose                                | Common props                                                                                       |
| --------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Modal`         | General dialog content                 | `open`, `onOpenChange`, `title`, `description`, `children`, `size`                                 |
| `AlertDialog`   | Read-only or action alert              | `open`, `onOpenChange`, `title`, `description`, `tone`, `children`                                 |
| `ConfirmDialog` | Destructive or reversible confirmation | `open`, `onOpenChange`, `title`, `description`, `confirmLabel`, `cancelLabel`, `onConfirm`, `tone` |
| `Drawer`        | Side-mounted panel                     | `open`, `onOpenChange`, `title`, `description`, `side`, `size`, `children`                         |

```tsx
<ConfirmDialog
  open={isOpen}
  onOpenChange={setIsOpen}
  title="Delete property?"
  description="This action cannot be undone."
  confirmLabel="Delete"
  tone="danger"
  onConfirm={handleDelete}
/>
```

## Loading and skeleton components

| Component          | Props and events                 | Usage                        |
| ------------------ | -------------------------------- | ---------------------------- |
| `LoadingSpinner`   | `size`, `className`, `label`     | Progress feedback            |
| `SkeletonLoader`   | `count`, `className`, `variant`  | Generic loading placeholders |
| `SkeletonCard`     | `className`                      | Card-shaped placeholder      |
| `SkeletonTableRow` | `columns`, `className`           | Table loading row            |
| `SkeletonGroup`    | `count`, `className`, `children` | Grouped placeholders         |

```tsx
{
  isLoading ? <SkeletonCard /> : <PropertyCard property={property} />;
}
```

## Navigation and selection

| Component          | Props and events                                                               | Usage                      |
| ------------------ | ------------------------------------------------------------------------------ | -------------------------- |
| `Breadcrumbs`      | `items`, `separator`, `className`                                              | Hierarchical page location |
| `Pagination`       | `page`, `totalPages`, `onPageChange`                                           | Page navigation            |
| `Tabs`             | `value`, `defaultValue`, `onValueChange`, `children`                           | Tabbed views               |
| `SearchableSelect` | `options`, `value`, `onChange`, `placeholder`, `disabled`, `searchPlaceholder` | Searchable choice          |
| `Tooltip`          | `content`, `children`, `side`, `align`                                         | Hover/focus hint           |

```tsx
<Pagination page={page} totalPages={lastPage} onPageChange={setPage} />
```

## Feedback and empty states

| Component                  | Props and events                                                    | Usage                         |
| -------------------------- | ------------------------------------------------------------------- | ----------------------------- |
| `EmptyState`               | `title`, `description`, `icon`, `action`, `className`               | No-result or empty-list state |
| `ErrorBoundary`            | `fallback`, `onError`, `children`                                   | Catches rendering errors      |
| `ErrorFallback`            | `error`, `resetErrorBoundary`, `compact`                            | Fallback UI                   |
| `ToastProvider` / `notify` | Toast options such as `title`, `description`, `variant`, `duration` | Notification feedback         |
| `PreviewImage`             | `src`, `alt`, `className`, `onLoad`, `onError`                      | Image preview                 |

```tsx
notify({
  title: "Saved",
  description: "The property settings were updated.",
  variant: "success",
});
```

## Accessibility requirements

- Every icon-only button needs `aria-label`.
- Inputs and selects need associated labels or `aria-label`.
- Dialogs must include a title and meaningful description.
- Loading states should expose text or `role="status"` for assistive technology.
- Preserve keyboard focus and native event behavior.

## Component discovery

Generated Storybook stories document visual variants for many shared components under `frontend/components/ui/*.stories.tsx`. Run:

```bash
cd frontend
pnpm run storybook
```
