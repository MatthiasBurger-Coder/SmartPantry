package de.smartpantry.shopping;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ShoppingSyncTest {
    @Test void fieldOrderingPreservesCausalEditsReservationsAndNanosecondTies() {
        var anchor=Instant.parse("2026-12-28T09:00:00Z");
        var previous=anchor.plusSeconds(60);
        var received=previous.plusSeconds(60);
        assertTrue(ShoppingFieldOrder.decide(1,2,1,previous,anchor,previous,received).accepted());
        assertFalse(ShoppingFieldOrder.decide(1,2,1,previous,anchor,previous.minusNanos(1),received).accepted());
        var newer=ShoppingFieldOrder.decide(0,2,0,previous,anchor,previous.plusNanos(1),received);
        assertTrue(newer.accepted());
        assertEquals(previous.plusNanos(1),newer.effectiveTime());
        assertFalse(ShoppingFieldOrder.decide(0,2,1,previous,anchor,received,received).accepted());
        assertFalse(ShoppingFieldOrder.decide(3,2,1,previous,anchor,received,received).accepted());
        assertFalse(ShoppingFieldOrder.decide(0,2,0,previous,null,null,received).accepted());
        var noConflict=ShoppingFieldOrder.decide(2,2,2,previous,null,null,received);
        assertTrue(noConflict.accepted());
        assertEquals(received,noConflict.effectiveTime());
    }
    @Test void clockToleranceIncludesBothBoundariesAndHoursOffline() {
        var anchor=Instant.parse("2026-12-28T09:00:00Z");
        var received=Instant.parse("2026-12-28T12:00:00Z");
        assertTrue(ShoppingFieldOrder.plausible(anchor,anchor.minusSeconds(300),received));
        assertFalse(ShoppingFieldOrder.plausible(anchor,anchor.minusSeconds(300).minusMillis(1),received));
        assertTrue(ShoppingFieldOrder.plausible(anchor,received.plusSeconds(300),received));
        assertFalse(ShoppingFieldOrder.plausible(anchor,received.plusSeconds(300).plusMillis(1),received));
        assertTrue(ShoppingFieldOrder.plausible(anchor,anchor.plusSeconds(3600),received));
        assertFalse(ShoppingFieldOrder.plausible(null,anchor,received));
        assertFalse(ShoppingFieldOrder.plausible(anchor,null,received));
        assertFalse(ShoppingFieldOrder.plausible(received.plusSeconds(1),received,received));
    }
}
