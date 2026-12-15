"""JSON nested deeper than a Python follows.

Pythons before 3.14 raise RecursionError from `json.loads` for such text; 3.14
reads it. `TooDeep` stands in for the `json` module of the older ones, so that
the tests say the same on every Python.
"""
import json

DEEP = "[" * 60000


class TooDeep:
    dumps = staticmethod(json.dumps)

    @staticmethod
    def loads(_text):
        raise RecursionError("maximum recursion depth exceeded while decoding a JSON array")
