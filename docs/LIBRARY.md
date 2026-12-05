# Library views and private collections

Search, status, sort, and collection filters combine. The Library shows 40
papers per page. Changing a filter returns to page one. Browser Back and reload
restore the selected view.

A saved paper without progress is **To read**. Each paper has a Reading status
control. Changing that status writes only identity, status and update time;
scroll position, read depth, anchors, marks and notes remain intact. Completion
remains explicit rather than being inferred from a percentage. Completed papers
remain searchable and can be reopened or changed back to Reading/To read.
A changed reading position moves a **To read** paper into **Reading**. Scrolling
through a **Done** paper preserves completion.

Collections are private, named groups of saved papers. Names are trimmed, limited
to 80 characters and unique for an owner ignoring case and surrounding spaces.
A saved paper may belong to several collections. All saved remains available.
Deleting a collection deletes only that collection and its memberships; it does
not unstar papers or erase notes/progress. Unstarring a paper removes its collection
memberships while leaving its reading state and notes intact.

Migration `20261204073537_library_collections.sql` adds the collection tables,
owner-only policies, the Library query, and the reading-status transition.
Memberships link a collection and a star owned by the same user. The migration
leaves existing stars, highlights, notes, and progress rows in place.

The SQL regression covers combined library filters, more than 40 tied rows,
no-progress mapping, reading-status transitions, private reads/writes and collection
deletion preservation. Browser cases cover collection CRUD, multiple membership,
cross-user RLS/FK attacks, status-only persistence, search/status/sort pagination
and Back/reload URL restoration on desktop and mobile.
