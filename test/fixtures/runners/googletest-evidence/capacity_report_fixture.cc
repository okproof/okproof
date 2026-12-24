#include <cstdlib>
#include <string_view>
#include "gtest/gtest.h"

namespace {
bool fits(int used, int capacity, int added) {
  return used >= 0 && used <= capacity && added >= 0 && added <= capacity - used;
}

class Capacity : public testing::Test {
 public:
  static void SetUpTestSuite() { RecordProperty("suite_property", "fixture"); }
};

TEST_F(Capacity, Ordinary) {
  RecordProperty("okproof", "257.ordinary");
  RecordProperty("case_property", "fixture");
  EXPECT_TRUE(fits(4, 10, 2));
}

TEST_F(Capacity, ExactLimit) {
  RecordProperty("okproof", "257.exact-limit");
  const char* control = std::getenv("EVIDENCE_CONTROL");
  const std::string_view mode = control ? control : "";
  if (mode == "skip" || mode == "mixed") {
    GTEST_SKIP() << "Deliberate local control; no assertion executed";
  }
  EXPECT_TRUE(fits(9, 10, mode == "fail" ? 2 : 1));
}
TEST_F(Capacity, RejectedControl) {
  RecordProperty("okproof", "257.exact-limit");
  EXPECT_TRUE(fits(9, 10, 2));
}
}  // namespace

int main(int argc, char** argv) {
  testing::InitGoogleTest(&argc, argv);
  testing::Test::RecordProperty("run_property", "fixture");
  return RUN_ALL_TESTS();
}
