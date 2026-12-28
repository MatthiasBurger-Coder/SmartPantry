package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class OpenPersonalSharesTest {
    private final UUID alex = UUID.randomUUID();
    private final UUID lisa = UUID.randomUUID();

    private OpenPersonalShares.Share share(UUID owner, String quantity, String unit) {
        return new OpenPersonalShares.Share(UUID.randomUUID(), owner, new BigDecimal(quantity), unit);
    }

    @Test void confirmedMergeKeepsBothOwnersAndWithdrawalReturnsOnlyLisasGlass() {
        var alexGlass = share(alex, "1", "Glas");
        var lisaGlass = share(lisa, "1", "Glas");
        var glasses = new OpenPersonalShares(alexGlass);
        glasses.addConfirmed(lisaGlass);
        assertEquals(new BigDecimal("2"), glasses.total());
        assertEquals(List.of(alexGlass, lisaGlass), glasses.shares());

        assertTrue(glasses.withdrawOwn(lisa, alexGlass.demandId()).isEmpty());
        assertEquals(lisaGlass, glasses.withdrawOwn(lisa, lisaGlass.demandId()).orElseThrow());
        assertTrue(glasses.withdrawOwn(lisa, lisaGlass.demandId()).isEmpty());
        assertEquals(List.of(alexGlass), glasses.shares());
        assertEquals(BigDecimal.ONE, glasses.total());

        assertEquals(alexGlass, glasses.withdrawOwn(alex, alexGlass.demandId()).orElseThrow());
        assertTrue(glasses.shares().isEmpty());
        assertEquals(BigDecimal.ZERO, glasses.total());
    }

    @Test void differentDemandsFromOnePersonRemainIndividuallyRetrievable() {
        var first = share(alex, "0.125", "kg");
        var second = share(alex, "0.2", "kg");
        var flour = new OpenPersonalShares(first);
        flour.addConfirmed(second);
        assertEquals(new BigDecimal("0.325"), flour.total());
        assertEquals(first, flour.withdrawOwn(alex, first.demandId()).orElseThrow());
        assertEquals(List.of(second), flour.shares());
    }

    @Test void addingTheSameDemandAgainDoesNotCountItTwiceOrTransferOwnership() {
        var original = share(alex, "1", "Glas");
        var glasses = new OpenPersonalShares(original);
        glasses.addConfirmed(new OpenPersonalShares.Share(original.demandId(), alex, new BigDecimal("1.000"), "Glas"));
        var conflicting = new OpenPersonalShares.Share(original.demandId(), lisa, BigDecimal.ONE, "Glas");
        assertThrows(IllegalArgumentException.class, () -> glasses.addConfirmed(conflicting));
        assertEquals(List.of(original), glasses.shares());
        assertEquals(BigDecimal.ONE, glasses.total());
    }

    @Test void incompatibleQuantitiesLeaveTheOriginalDemandIntact() {
        var original = share(lisa, "0.5", "kg");
        var flour = new OpenPersonalShares(original);
        assertThrows(IllegalArgumentException.class, () -> flour.addConfirmed(share(alex, "500", "g")));
        assertThrows(IllegalArgumentException.class, () -> share(alex, "0", "kg"));
        assertThrows(IllegalArgumentException.class, () -> share(alex, "-1", "kg"));
        assertEquals(List.of(original), flour.shares());
        assertEquals(new BigDecimal("0.5"), flour.total());
    }
}
