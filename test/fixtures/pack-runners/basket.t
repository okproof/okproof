use strict;
use warnings;
use Test::More;

sub subtotal {
    my $sum = 0;
    $sum += $_->[0] * $_->[1] for @_;
    return $sum;
}

sub total {
    my $amount = subtotal(@_);
    return $amount < 2000 ? $amount + 300 : $amount;
}

is(subtotal([250, 2], [450, 1]), 950, 'calculate basket subtotal [okproof:1.1]');
unless ($ENV{OKPROOF_SMOKE_PARTIAL}) {
    is(total([950, 2]), 2200, 'add delivery below the minimum [okproof:1.2]');
    is(total([1000, 2]), 2000, 'do not add delivery at the minimum [okproof:1.2]');
}
done_testing();
