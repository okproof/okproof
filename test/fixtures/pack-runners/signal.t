use strict;
use warnings;
use Test::More;

sub base_signal {
    my $sum = 0;
    $sum += $_->[0] * $_->[1] for @_;
    return $sum;
}

sub adjusted_signal {
    my $base = base_signal(@_);
    return $base < 2000 ? $base + 300 : $base;
}

is(base_signal([250, 2], [450, 1]), 950, 'calculate weighted signal [okproof:1.1]');
unless ($ENV{OKPROOF_SMOKE_PARTIAL}) {
    is(adjusted_signal([950, 2]), 2200, 'apply offset below the threshold [okproof:1.2]');
    is(adjusted_signal([1000, 2]), 2000, 'do not apply offset at the threshold [okproof:1.2]');
}
done_testing();
