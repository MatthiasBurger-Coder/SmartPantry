package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CardActionTest {
    private final UUID alex=UUID.randomUUID(), lisa=UUID.randomUUID(), all=UUID.randomUUID();
    private final Map<UUID,BigDecimal> milk=Map.of(alex,BigDecimal.ONE,lisa,BigDecimal.valueOf(2),all,BigDecimal.ONE);

    @Test void correctionReleasesOnlyLisasLiterAndTakingItRestoresTheShare() {
        var kept=Map.of(alex,BigDecimal.ONE,lisa,BigDecimal.ONE,all,BigDecimal.ONE);
        var correction=new CardAction(alex,UUID.randomUUID(),all,milk,UUID.randomUUID(),kept);
        assertEquals(kept,correction.targets(Map.of(),milk));
        var rest=Map.of(lisa,BigDecimal.ONE);
        var take=new CardAction(alex,UUID.randomUUID(),all,rest,null,Map.of());
        assertEquals(Map.of(lisa,BigDecimal.valueOf(2)),take.targets(rest,kept));
    }

    @Test void fullReturnAndStaleOrPartialCorrections() {
        var zero=Map.of(alex,BigDecimal.ZERO,lisa,BigDecimal.ZERO,all,BigDecimal.ZERO);
        var correction=new CardAction(alex,lisa,all,milk,alex,zero);
        assertEquals(zero,correction.targets(Map.of(),milk));
        assertTrue(correction.payload().contains(lisa.toString()));
        var moved=Map.of(alex,BigDecimal.valueOf(2),lisa,BigDecimal.ONE,all,BigDecimal.ONE);
        assertTrue(correction.targets(Map.of(),moved).isEmpty());
        assertTrue(correction.targets(Map.of(),Map.of()).isEmpty());
        var incomplete=new CardAction(alex,lisa,all,milk,alex,Map.of(lisa,BigDecimal.ONE));
        assertTrue(incomplete.targets(Map.of(),milk).isEmpty());
        var extra=new java.util.HashMap<>(zero);
        extra.put(UUID.randomUUID(),BigDecimal.ZERO);
        assertTrue(new CardAction(alex,lisa,all,milk,alex,extra).targets(Map.of(),milk).isEmpty());
    }

    @Test void invalidAmountsOrMissingSharesRejectEntireCard() {
        for (int n : new int[]{-1,3}) {
            var invalid=Map.of(alex,BigDecimal.ZERO,lisa,BigDecimal.valueOf(n),all,BigDecimal.ZERO);
            var correction=new CardAction(alex,UUID.randomUUID(),all,milk,UUID.randomUUID(),invalid);
            assertTrue(correction.targets(Map.of(),milk).isEmpty());
        }
        var take=new CardAction(alex,UUID.randomUUID(),all,milk,null,Map.of());
        assertTrue(take.targets(Map.of(lisa,BigDecimal.valueOf(2)),Map.of()).isEmpty());
    }
}
