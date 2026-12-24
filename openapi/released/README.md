# The released API

`openapi.json` here is the API that **production serves**: the document of commit
`c7e9d91026f470b5b9269e8ae1f80550cdb8f033`. CI compares the document of each
change with it and fails when an app that works today would stop working:

- a route is removed, even one marked as deprecated;
- a field is removed from an answer, may become null, or changes type;
- a list of known values gets a new one: an installed app cannot read it;
- a request needs a field it did not need, or no longer takes one.

A new route, a new field in an answer and a new optional input are fine.

The tool is [oasdiff](https://github.com/oasdiff/oasdiff), pinned in
[`check-released.sh`](../check-released.sh). `severity-levels.txt` holds the
breaks that it only warns about and that stop us.

The repository has no tag for what production runs, and a document that follows
each merge would be wrong: installed apps talk to production, which can be many
merges behind. That is why the document is committed here.

## A break that is wanted

Add the line to [`accepted-breaks.txt`](accepted-breaks.txt), with a comment that
says why no installed app needs the old form. The reviewer sees it in the pull
request. Copy the method, the path and the sentence that the failure prints:

```text
error	[api-path-removed-without-deprecation] at released/openapi.json
	in API POST /schools/univ-orleans/students
		API path removed without deprecation
```

becomes

```text
POST /schools/univ-orleans/students API path removed without deprecation
```

If an installed app uses it, keep the old form instead. The recordings of
[the installed versions](../../server/README.md#installed-versions) say which app
reads which field, and they fail too.

## After production is deployed

The image of production is named after its commit, `main-<commit>`. In a pull
request of its own:

1. `git show <commit>:openapi/openapi.json > openapi/released/openapi.json`
2. Remove the lines of `accepted-breaks.txt` that are no longer needed.
3. Write the commit at the top of this page.
4. Run `./openapi/check-released.sh`.

Going back to an older image is the same, with the older commit. When this is
forgotten, new routes are not protected yet, but nothing old loses its
protection.
