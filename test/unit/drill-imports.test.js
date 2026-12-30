// Mocked IDE auto-import in Drill mode: the import lines are taken out of a drill's
// Answer at runtime (so they are not typed), and each one pops back in, read only,
// once the typed code uses the symbol it brings in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importSymbol, splitImports, usesSymbol, resolveImports } from '../../src/core/drill/imports.js';

const MAIN_CLASS = `package com.example.todo;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}`;

const MAIN_CLASS_CODE = `package com.example.todo;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}`;

// ---------- importSymbol ----------

test('importSymbol gives the simple class name a normal import brings in', () => {
  assert.equal(importSymbol('import org.springframework.boot.autoconfigure.SpringBootApplication;'), 'SpringBootApplication');
  assert.equal(importSymbol('import java.time.LocalDate;'), 'LocalDate');
});

test('importSymbol gives the member name a static import brings in', () => {
  assert.equal(importSymbol('import static org.assertj.core.api.Assertions.assertThat;'), 'assertThat');
  assert.equal(importSymbol('import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;'), 'get');
});

test('importSymbol tolerates indentation and spaces before the semicolon', () => {
  assert.equal(importSymbol('   import   java.util.List  ;  '), 'List');
});

test('importSymbol has no symbol for a wildcard import', () => {
  assert.equal(importSymbol('import java.util.*;'), null);
  assert.equal(importSymbol('import static org.mockito.Mockito.*;'), null);
});

test('importSymbol is null for lines that are not imports', () => {
  for (const line of ['package com.example.todo;', '@SpringBootApplication', 'importantThing();', 'import java.util.List', '// import java.util.List;', 'import: true', '']) {
    assert.equal(importSymbol(line), null, JSON.stringify(line));
  }
});

// ---------- splitImports ----------

test('splitImports takes the imports out of a class with a package, keeping the package line', () => {
  const { imports, code } = splitImports(MAIN_CLASS);
  assert.deepEqual(imports, [
    { line: 'import org.springframework.boot.SpringApplication;', symbol: 'SpringApplication', static: false, wildcard: false },
    { line: 'import org.springframework.boot.autoconfigure.SpringBootApplication;', symbol: 'SpringBootApplication', static: false, wildcard: false },
  ]);
  assert.equal(code, MAIN_CLASS_CODE, 'the import lines and the one blank line after them are gone');
});

test('splitImports handles imports with no package line, and static imports', () => {
  const answer = `import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
class TodoRepositoryTest {
    void check() {
        assertThat(1).isEqualTo(1);
    }
}`;
  const { imports, code } = splitImports(answer);
  assert.deepEqual(
    imports.map((i) => [i.symbol, i.static]),
    [
      ['DataJpaTest', false],
      ['assertThat', true],
    ]
  );
  assert.equal(imports[1].line, 'import static org.assertj.core.api.Assertions.assertThat;');
  assert.ok(code.startsWith('@DataJpaTest\nclass TodoRepositoryTest {'), code);
});

test('splitImports removes only one blank line after the import block', () => {
  const { code } = splitImports('import a.B;\n\n\nclass X {\n}');
  assert.equal(code, '\nclass X {\n}');
});

test('splitImports also removes blank lines between groups of imports', () => {
  const answer = 'package p;\n\nimport jakarta.persistence.Entity;\n\nimport java.time.Instant;\n\nimport static java.util.Objects.requireNonNull;\n\n@Entity\nclass X {\n}';
  const { imports, code } = splitImports(answer);
  assert.deepEqual(
    imports.map((i) => i.symbol),
    ['Entity', 'Instant', 'requireNonNull']
  );
  assert.equal(code, 'package p;\n\n@Entity\nclass X {\n}');
});

test('splitImports marks a wildcard import, with no symbol', () => {
  const { imports, code } = splitImports('import java.util.*;\n\nclass X {\n}');
  assert.deepEqual(imports, [{ line: 'import java.util.*;', symbol: null, static: false, wildcard: true }]);
  assert.equal(code, 'class X {\n}');
});

test('splitImports keeps the import line as written but trimmed', () => {
  const { imports } = splitImports('   import java.util.List;   \nclass X {}');
  assert.equal(imports[0].line, 'import java.util.List;');
});

test('splitImports leaves code with no imports exactly as it is', () => {
  const answer = 'package com.example.todo.todo;\n\npublic class TodoNotFoundException extends RuntimeException {\n}';
  assert.deepEqual(splitImports(answer), { imports: [], code: answer });
});

test('splitImports leaves a YAML answer alone', () => {
  const yaml = 'spring:\n  application:\n    name: todo\n  jpa:\n    show-sql: true';
  assert.deepEqual(splitImports(yaml, { language: 'yaml' }), { imports: [], code: yaml });
});

test('splitImports only looks for imports in Java', () => {
  const text = 'import a.B;\nkey: value';
  assert.deepEqual(splitImports(text, { language: 'yaml' }), { imports: [], code: text });
  assert.equal(splitImports(text, { language: 'java' }).imports.length, 1);
});

test('splitImports copes with an empty or missing answer and Windows line endings', () => {
  assert.deepEqual(splitImports(''), { imports: [], code: '' });
  assert.deepEqual(splitImports(null), { imports: [], code: '' });
  const { imports, code } = splitImports('import a.B;\r\n\r\nclass X {}');
  assert.equal(imports[0].symbol, 'B');
  assert.equal(code, 'class X {}');
});

// ---------- usesSymbol ----------

test('usesSymbol matches the symbol as a whole word anywhere in the typed code', () => {
  assert.equal(usesSymbol('@SpringBootApplication', 'SpringBootApplication'), true);
  assert.equal(usesSymbol('        SpringApplication.run(TodoApplication.class, args);', 'SpringApplication'), true);
  assert.equal(usesSymbol('List<Todo> result', 'List'), true);
  assert.equal(usesSymbol('assertThat(result)', 'assertThat'), true);
});

test('usesSymbol does not match a partial prefix or a longer name', () => {
  assert.equal(usesSymbol('Spring', 'SpringApplication'), false);
  assert.equal(usesSymbol('SpringApplicatio', 'SpringApplication'), false);
  assert.equal(usesSymbol('@SpringBootApplication', 'SpringApplication'), false);
  assert.equal(usesSymbol('SpringApplicationRunner', 'SpringApplication'), false);
  assert.equal(usesSymbol('MySpringApplication', 'SpringApplication'), false);
  assert.equal(usesSymbol('my_List', 'List'), false);
  assert.equal(usesSymbol('$List', 'List'), false);
});

test('usesSymbol is false without a symbol or typed text', () => {
  assert.equal(usesSymbol('', 'List'), false);
  assert.equal(usesSymbol('List', null), false);
  assert.equal(usesSymbol(undefined, 'List'), false);
});

// ---------- resolveImports ----------

const MAIN_IMPORTS = splitImports(MAIN_CLASS).imports;
const SPRING_APPLICATION = 'import org.springframework.boot.SpringApplication;';
const SPRING_BOOT_APPLICATION = 'import org.springframework.boot.autoconfigure.SpringBootApplication;';

test('resolveImports is empty before anything is typed', () => {
  assert.deepEqual(resolveImports(MAIN_IMPORTS, ''), []);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, '   \n\n'), []);
});

test('resolveImports adds an import once its symbol is typed as a whole word', () => {
  assert.deepEqual(resolveImports(MAIN_IMPORTS, 'package com.example.todo;\n\n@SpringBootApplication'), [SPRING_BOOT_APPLICATION]);
});

test('resolveImports does not add an import for a partial prefix of its symbol', () => {
  assert.deepEqual(resolveImports(MAIN_IMPORTS, 'Spring'), []);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, '@SpringBoot'), []);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, '@SpringBootApplication\n        Spring'), [SPRING_BOOT_APPLICATION]);
});

test('resolveImports removes an import again once its symbol is deleted', () => {
  const typed = '@SpringBootApplication\nclass A {\n  SpringApplication.run';
  assert.deepEqual(resolveImports(MAIN_IMPORTS, typed), [SPRING_APPLICATION, SPRING_BOOT_APPLICATION]);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, typed.replace('SpringApplication.run', 'Spring')), [SPRING_BOOT_APPLICATION]);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, '@SpringBootApp'), []);
});

test('resolveImports keeps the original import order, whatever order the symbols are typed in', () => {
  // SpringBootApplication is typed first but SpringApplication comes first in the answer.
  assert.deepEqual(resolveImports(MAIN_IMPORTS, '@SpringBootApplication\nSpringApplication'), [SPRING_APPLICATION, SPRING_BOOT_APPLICATION]);
  assert.deepEqual(resolveImports(MAIN_IMPORTS, 'SpringApplication\n@SpringBootApplication'), [SPRING_APPLICATION, SPRING_BOOT_APPLICATION]);
});

test('resolveImports adds a static import when its member is typed', () => {
  const { imports } = splitImports('import static org.assertj.core.api.Assertions.assertThat;\nclass T {}');
  assert.deepEqual(resolveImports(imports, 'assertTh'), []);
  assert.deepEqual(resolveImports(imports, 'assertThat(result)'), ['import static org.assertj.core.api.Assertions.assertThat;']);
});

test('resolveImports shows a wildcard import as soon as anything is typed', () => {
  const { imports } = splitImports('import java.util.*;\nimport java.time.Instant;\n\nclass X {}');
  assert.deepEqual(resolveImports(imports, ''), []);
  assert.deepEqual(resolveImports(imports, 'c'), ['import java.util.*;']);
  assert.deepEqual(resolveImports(imports, 'class X { Instant at; }'), ['import java.util.*;', 'import java.time.Instant;']);
});

test('resolveImports has nothing for a drill without imports', () => {
  assert.deepEqual(resolveImports([], 'anything at all'), []);
  assert.deepEqual(resolveImports(null, 'anything at all'), []);
});
