---
id: todo-14-manual-mapper
title: Manual mapper
track: 01-todo-app
order: 14
---

## Task

Write TodoMapper by hand as a Spring bean with three methods: turn a CreateTodoRequest into a new Todo, turn a Todo into a TodoResponse, and copy an UpdateTodoRequest onto an existing Todo.

## Hint

@Component, the Todo constructor, the TodoResponse constructor fed by the getters, and the setters for the update.

## Answer

```java
@Component
public class TodoMapper {

    public Todo toEntity(CreateTodoRequest request) {
        return new Todo(request.title(), request.dueDate());
    }

    public TodoResponse toResponse(Todo todo) {
        return new TodoResponse(todo.getId(), todo.getTitle(), todo.isDone(),
                todo.getDueDate(), todo.getCreatedAt(), todo.getUpdatedAt());
    }

    public void update(UpdateTodoRequest request, Todo todo) {
        todo.setTitle(request.title());
        todo.setDone(request.done());
        todo.setDueDate(request.dueDate());
    }
}
```

## Blanks

- `@Component`
- `toEntity`
- `toResponse`
- `request.title()`
- `todo.isDone()`
- `todo.setDone`
