package com.cv.site.ingester.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class BinanceWebSocketClientTest {

    private static final long RECONNECT_DELAY_MS = 50;

    private SimpleMeterRegistry registry;
    private BinanceWebSocketClient client;

    @BeforeEach
    void setUp() throws Exception {
        // A port nobody listens on: every connection attempt is refused
        int closedPort;
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            closedPort = socket.getLocalPort();
        }
        registry = new SimpleMeterRegistry();
        client = new BinanceWebSocketClient("ws://127.0.0.1:" + closedPort, RECONNECT_DELAY_MS, 30,
                mock(KafkaProducerService.class), new ObjectMapper(), registry);
    }

    @AfterEach
    void tearDown() {
        client.disconnect();
    }

    @Test
    void keepsRetryingWhenReconnectionAttemptsFail() throws Exception {
        client.connect();

        assertThat(waitForReconnections(3)).isGreaterThanOrEqualTo(3);
    }

    @Test
    void stopsRetryingAfterDisconnect() throws Exception {
        client.connect();
        waitForReconnections(1);

        client.disconnect();
        Thread.sleep(RECONNECT_DELAY_MS * 4);
        double afterDisconnect = reconnections();
        Thread.sleep(RECONNECT_DELAY_MS * 10);

        assertThat(reconnections()).isEqualTo(afterDisconnect);
    }

    private double waitForReconnections(int expected) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
        while (reconnections() < expected && System.nanoTime() < deadline) {
            Thread.sleep(10);
        }
        return reconnections();
    }

    private double reconnections() {
        return registry.get("binance.websocket.reconnections").counter().count();
    }
}
