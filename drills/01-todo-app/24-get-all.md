---
id: todo-24-get-all
title: GET all with an optional filter
track: 01-todo-app
order: 24
---

## Task

Add GET /todos. An optional query parameter openOnly (false when it is missing) is passed to todoService.findAll, which returns a List of TodoResponse.

## Hint

@GetMapping with no path, and @RequestParam with a default value.

## Answer

```java
@GetMapping
public List<TodoResponse> findAll(@RequestParam(defaultValue = "false") boolean openOnly) {
    return todoService.findAll(openOnly);
}
```

## Blanks

- `@GetMapping`
- `List<TodoResponse>`
- `@RequestParam(defaultValue = "false")`
