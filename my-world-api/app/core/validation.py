import re

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
SLUG_REGEX = re.compile(SLUG_PATTERN)
