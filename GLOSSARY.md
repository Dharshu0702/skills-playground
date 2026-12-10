# Kanban Board

A single-page board where one person tracks issues as cards moving through a fixed workflow, left to right, from idea to done.

## Language

**Board**:
The single workspace holding all **Columns** and their **Cards**. There is exactly one.
_Avoid_: Project, workspace, dashboard

**Column**:
One of five fixed, ordered stages a **Card** can sit in: Backlog, Selected for Development, In Progress, In Review, Done. A **Column** holds an ordered list of **Cards**.
_Avoid_: Lane, list, status (as a separate field)

**Card**:
A single issue on the **Board**, with a **Card ID**, a title, an **Epic** (optional), a **Priority** and a **Description** (optional). A **Card** sits in exactly one **Column**, and its status is that **Column**'s name.
_Avoid_: Issue, ticket, task

**Card ID**:
The human-readable identifier of a **Card**, in the form `KAN-<n>`. Issued once and never reused, even after the **Card** is deleted.
_Avoid_: Key, number

**Epic**:
A free-text label grouping related **Cards** under a larger theme. Optional on a **Card**; not an entity of its own.
_Avoid_: Theme, initiative, project

**Description**:
Optional free text of up to 1,000 characters on a **Card**, for the detail that does not fit in the title. Shown as plain text with its line breaks kept; never interpreted as HTML. Empty when not set.
_Avoid_: Notes, body, details

**Priority**:
How urgent a **Card** is: Low, Medium or High. New **Cards** default to Medium. It is shown on the **Card** but does not decide its position in a **Column**.
_Avoid_: Severity, rank, importance

**Move**:
Dragging a **Card** to a **Column**, at a chosen position. It may go from any **Column** to any other, including backwards, and the chosen position is kept.
_Avoid_: Transition, promote
