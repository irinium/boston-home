#!/usr/bin/env python3
"""Inline board/BOARD.md and board/LOG.md into the office page.

Usage (on the board branch): python3 office/build.py
Writes office/office.html next to this script; republish that file as the artifact.
"""
import datetime
import pathlib
import re

here = pathlib.Path(__file__).resolve().parent
board_dir = here.parent
page = (here / "template.html").read_text(encoding="utf-8")


def block(tag, name, text):
    text = text.replace("</script", "<\\/script")
    return f'<!--{tag}-->\n<script type="text/plain" id="{name}">\n{text}\n</script>\n<!--/{tag}-->'


def put(page, tag, html):
    return re.sub(rf"<!--{tag}-->.*?<!--/{tag}-->", lambda _: html, page, flags=re.S)


page = put(page, "BOARD", block("BOARD", "board-data", (board_dir / "BOARD.md").read_text(encoding="utf-8")))
page = put(page, "LOG", block("LOG", "log-data", (board_dir / "LOG.md").read_text(encoding="utf-8")))
stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
page = put(page, "STAMP", f'<!--STAMP--><script>window.BOARD_STAMP = "{stamp}";</script><!--/STAMP-->')
(here / "office.html").write_text(page, encoding="utf-8")
print(here / "office.html")
