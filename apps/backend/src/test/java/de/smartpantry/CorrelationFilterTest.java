package de.smartpantry;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockFilterChain;

import static de.smartpantry.CorrelationFilter.HEADER;
import static org.junit.jupiter.api.Assertions.*;

class CorrelationFilterTest {
    @Test
    void onlyOneValidHeaderMayBeReused() throws Exception {
        String id = UUID.randomUUID().toString();
        for (String[] values : new String[][]{{id}, {}, {"invalid"}, {id, id}, {id + "," + id}}) {
            var request = new MockHttpServletRequest();
            var response = new MockHttpServletResponse();
            for (String value : values) request.addHeader(HEADER, value);
            new CorrelationFilter().doFilter(request, response, new MockFilterChain());
            String result = response.getHeader(HEADER);
            assertEquals(1, response.getHeaders(HEADER).size());
            assertEquals(request.getAttribute(HEADER), result);
            assertEquals(4, UUID.fromString(result).version());
            assertEquals(values.length == 1 && id.equals(values[0]), id.equals(result));
        }
    }
}
