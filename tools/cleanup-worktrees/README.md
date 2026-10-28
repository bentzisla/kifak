# cleanup-worktrees

Removes the worktrees and branches whose work is already in `origin/main` (audit OPS-04: agent worktrees and merged
branches pile up by the hundred). Dry run by default; run it after a release.

```bash
node tools/cleanup-worktrees/index.mjs                    # list what would go and why the rest stays
node tools/cleanup-worktrees/index.mjs --apply            # remove those worktrees and local branches
node tools/cleanup-worktrees/index.mjs --apply --remote   # and delete those branches on origin
```

A branch counts as done when merging it into `origin/main` would change nothing (`git merge-tree --write-tree` gives
main's own tree): merge commits, squash merges and work that landed another way all pass, and a branch with anything
main lacks never does. It never touches the main worktree, a detached worktree (the phone build's), a locked worktree,
a worktree with any uncommitted or untracked file, `main`, `section4`, the branch the checkout is on, or anything whose
last commit is younger than 3 days (`--min-age-days N`), so a thread that just branched off main keeps its branch.

On Windows a worktree whose `node_modules` has paths over 260 characters can fail to remove; the script reports it and
goes on. Delete that folder with `rmdir /s /q \\?\C:\…`, then run the script again (`git worktree prune` runs each time).
