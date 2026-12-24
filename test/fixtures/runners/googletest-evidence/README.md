# Native GoogleTest reports

These reports were captured with GoogleTest v1.18.0 (`063de7e9578f82b369302001269680b4b1553359`) from `capacity_report_fixture.cc`. Local source paths, timestamps, and durations were normalized; the testcase elements, statuses, and properties were not rewritten.

Build the fixture against GoogleTest's `src/gtest-all.cc` with C++17 and the library root and `include` directory on the include path. Run with `--gtest_output=xml:<scenario>.xml`.

| Scenario | `--gtest_filter` | `EVIDENCE_CONTROL` |
| --- | --- | --- |
| Complete | `Capacity.*-Capacity.RejectedControl` | unset |
| Omitted | `Capacity.Ordinary` | unset |
| Failed | `Capacity.*-Capacity.RejectedControl` | `fail` |
| Skipped | `Capacity.*-Capacity.RejectedControl` | `skip` |
| Mixed | `Capacity.*` | `mixed` |
