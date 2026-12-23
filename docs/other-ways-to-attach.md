# Other ways to attach a criterion to a test

A `[okproof:<id>]` tag in the test title is the default. Three more ways, for tests whose titles you cannot edit:

- **Playwright annotation.** With the okproof reporter, `test('plays', { annotation: { type: 'okproof', description: '7.play' } }, ...)`
  (or `test.info().annotations.push(...)`) claims criterion `7.play`. Several ids may be comma or space separated.
  Lint does not see annotations in source, only the reporter does, so run the gate with the reporter's results.
- **Mapping file.** `.okproof/mapping.json` maps a criterion to tests by their exact reported title:

  ```json
  { "7.login": ["Signs in with a password"], "7.lock": [{ "title": "Locks out after 5 tries", "file": "tests/auth.test.ts" }] }
  ```

  The tag is added to the matching test's title when the results are read (ingest, gate, review). Entries that match
  no test are listed, and the file is under the same CODEOWNERS rule as the proof files. With `--base`, the gate lists
  each entry added since the base, and `--require-new-tests-for-new-claims` fails it (see [trust.md](trust.md)).
- **pytest marker.** `@pytest.mark.okproof("7.1")` (several ids: `@pytest.mark.okproof("7.1", "7.2")`) claims criterion
  `7.1`. pytest does not write markers to JUnit XML, so add this to `conftest.py`, which records each marker as a
  testcase property that pytest does write:

  ```python
  import pytest


  def pytest_configure(config):
      config.addinivalue_line("markers", "okproof(*ids): claim okproof criteria for this test")


  @pytest.fixture(autouse=True)
  def _okproof_marker(request, record_property):
      for mark in request.node.iter_markers("okproof"):
          for criterion in mark.args:
              record_property("okproof", str(criterion))
  ```

  Then run `python -m pytest --junitxml=junit.xml` (the default `junit_family=xunit2` writes the properties) and ingest
  `junit.xml`. okproof reads a testcase property named `okproof` (also `okproof.id`, `okproof_id`,
  `pytest.mark.okproof`, `mark.okproof`, `marker.okproof`; the value is one or more ids separated by commas or spaces,
  or a printed marker such as `Mark(name='okproof', args=('7.1',), kwargs={})`) and adds the tag to the test's title
  when the results are read, exactly as if the title carried it. `okproof lint` reads the decorator in the test source,
  so a marked test with no assertion is still reported weak. A marker on a class or `pytestmark` at module level is
  applied by pytest to each test, so the fixture records it for every test; lint reads only decorators on test functions.

# Sharded Playwright runs

Under `--shard`, the okproof reporter writes `okproof-results/shard-<n>-of-<total>.json` (CTRF, with assertion counts and
no PR comment). Set `resultsFile` in the reporter options to write it for unsharded runs too. Upload each shard's file as
an artifact, download them into one folder, and run `okproof gate --results 'okproof-results/*.json'`: the files are merged
(a test seen twice keeps its worst result).
