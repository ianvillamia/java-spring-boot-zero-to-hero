---
id: todo-08-custom-query
title: Custom JPQL query
track: 01-todo-app
order: 8
---

## Task

Add a repository method findOverdue that returns the open todos due before a given date, earliest first. Write it as a JPQL query in a text block, with a named parameter.

## Hint

@Query with a JPQL select on the entity (not the table), and @Param binding :today.

## Answer

```java
@Query("""
        select t from Todo t
        where t.done = false and t.dueDate < :today
        order by t.dueDate
        """)
List<Todo> findOverdue(@Param("today") LocalDate today);
```

## Blanks

- `@Query`
- `select t from Todo t`
- `:today`
- `@Param("today")`
