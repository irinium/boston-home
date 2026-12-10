
## Her photo's status in the app (B48)

`my_account()` returns `photo_status`: `none`, `pending` (waiting for a moderator, also when the photo has no review row), `approved`, or `rejected` (a moderator rejected her last photo; `decide_photo` clears `photo_path`). The profile screen says "A moderator is reviewing your photo" or "did not approve your last photo"; the listing editor and the request form say she can publish or send requests once the photo is approved, instead of asking her to add a photo she already has. Older servers without the field leave the app as it was.
