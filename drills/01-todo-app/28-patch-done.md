---
id: todo-28-patch-done
title: PATCH mark done
track: 01-todo-app
order: 28
---

## Task

Add PATCH /todos/{id}/done, which marks one todo as done and returns it. The request has no body.

## Hint

@PatchMapping with the /{id}/done path, and @PathVariable.

## Answer

```java
@PatchMapping("/{id}/done")
public TodoResponse markDone(@PathVariable Long id) {
    return todoService.markDone(id);
}
```

## Blanks

- `@PatchMapping("/{id}/done")`
- `@PathVariable`
