package com.tumipay.payin.contract;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.assertj.core.api.InstanceOfAssertFactories;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

class OpenApiContractTest {

	/** Maven runs the tests from bff/. */
	private static final Path CONTRACT = Path.of("..", "contracts", "openapi.yaml");

	private static final Path EVENTS = Path.of("..", "contracts", "events.md");

	private static final Set<String> HTTP_METHODS = Set.of("get", "post", "put", "patch", "delete");

	private static Map<String, Object> contract;

	@BeforeAll
	static void readContract() throws IOException {
		contract = new Yaml().load(Files.readString(CONTRACT));
	}

	@Test
	@DisplayName("defines every operation with its status codes")
	void definesEveryOperationWithItsStatusCodes() {
		Map<String, Set<String>> operations = new TreeMap<>();
		child(contract, "paths").forEach((path, item) -> asMap(item).forEach((method, operation) -> {
			if (HTTP_METHODS.contains(method)) {
				operations.put(method.toUpperCase() + " " + path,
						new TreeSet<>(child(asMap(operation), "responses").keySet()));
			}
		}));

		assertThat(operations).containsExactlyInAnyOrderEntriesOf(Map.of(
				"POST /api/session", Set.of("204", "403", "500"),
				"GET /api/session", Set.of("200", "401", "500"),
				"DELETE /api/session", Set.of("204", "401", "403", "500"),
				"GET /api/assets", Set.of("200", "401", "500"),
				"POST /api/payins", Set.of("200", "201", "400", "401", "403", "409", "500"),
				"GET /api/pay/{token}", Set.of("200", "404", "500"),
				"GET /api/pay/{token}/events", Set.of("200", "404", "500"),
				"POST /api/simulator/payins/{payin_id}/events", Set.of("200", "400", "404", "409", "500")));
	}

	@Test
	@DisplayName("payment view has exactly the approved fields")
	void paymentViewHasExactlyTheApprovedFields() {
		Map<String, Object> view = schema("PaymentView");

		assertThat(child(view, "properties")).containsOnlyKeys("reference", "status", "version", "amount", "asset",
				"decimals", "network", "deposit_address", "address_memo", "confirmations", "required_confirmations",
				"tx_hash", "explorer_url", "expires_at", "server_time", "payment_uri", "hold_reason", "reorg_detected");
		assertThat(view.get("required")).asInstanceOf(InstanceOfAssertFactories.LIST)
			.containsExactlyInAnyOrder("reference", "status", "version", "amount", "asset", "decimals", "network",
					"confirmations", "required_confirmations", "server_time", "reorg_detected");
	}

	@Test
	@DisplayName("[F2 5.10] the channel is a public event stream")
	void channelIsAPublicEventStream() {
		Map<String, Object> channel = child(child(child(contract, "paths"), "/api/pay/{token}/events"), "get");

		assertThat(channel.get("security")).asInstanceOf(InstanceOfAssertFactories.LIST).isEmpty();
		assertThat(child(child(child(channel, "responses"), "200"), "content")).containsOnlyKeys("text/event-stream");
	}

	@Test
	@DisplayName("[F2 5.10] documents both messages of the channel and the version")
	void documentsTheMessagesOfTheChannel() throws IOException {
		assertThat(Files.readString(EVENTS)).contains("event: payment", "id: 7", "event: heartbeat", "server_time");
	}

	@Test
	@DisplayName("defines the hold reasons and the simulator values")
	void definesTheHoldReasonsAndTheSimulatorValues() {
		assertThat(schema("HoldReason")).containsEntry("enum", List.of("UNDERPAID", "OVERPAID", "LATE", "REVERTED"));
		assertThat(schema("SimulatorAmount")).containsEntry("enum", List.of("EXACT", "LOWER", "HIGHER"));
		assertThat(schema("SimulatorEventType").get("enum")).asInstanceOf(InstanceOfAssertFactories.LIST)
			.containsExactlyInAnyOrder("ASSIGN_ADDRESS", "DETECT_PAYMENT", "ADD_CONFIRMATIONS", "SETTLE",
					"REPEAT_PAYMENT", "EXPIRE", "REORG", "FAIL", "REPEAT_UPDATE", "REPEAT_PREVIOUS_UPDATE");
	}

	@Test
	@DisplayName("every property name is snake_case")
	void everyPropertyNameIsSnakeCase() {
		List<String> names = properties().stream().map(Property::name).toList();

		assertThat(names).hasSizeGreaterThan(30).allMatch(name -> name.matches("[a-z][a-z0-9]*(_[a-z0-9]+)*"));
	}

	@Test
	@DisplayName("amounts are strings")
	void amountsAreStrings() {
		// The simulator's `amount` is a choice (EXACT, LOWER, HIGHER), not a quantity.
		Object simulatorAmount = child(schema("SimulatorEvent"), "properties").get("amount");
		List<Property> amounts = properties().stream()
			.filter(property -> property.name().equals("amount") && property.schema() != simulatorAmount)
			.toList();

		assertThat(amounts).hasSize(2).allSatisfy(amount -> {
			assertThat(amount.schema()).containsEntry("type", "string");
			assertThat(amount.schema()).containsEntry("pattern", "^[1-9][0-9]*$");
		});
	}

	private record Property(String name, Map<String, Object> schema) {
	}

	/** Every property of every schema, nested ones included. */
	private static List<Property> properties() {
		List<Property> found = new ArrayList<>();
		child(child(contract, "components"), "schemas").values().forEach(schema -> collect(asMap(schema), found));
		return found;
	}

	private static void collect(Map<String, Object> schema, List<Property> found) {
		if (schema.containsKey("properties")) {
			child(schema, "properties").forEach((name, value) -> {
				found.add(new Property(name, asMap(value)));
				collect(asMap(value), found);
			});
		}
		if (schema.containsKey("items")) {
			collect(child(schema, "items"), found);
		}
	}

	private static Map<String, Object> schema(String name) {
		return child(child(child(contract, "components"), "schemas"), name);
	}

	private static Map<String, Object> child(Map<String, Object> parent, String key) {
		assertThat(parent).containsKey(key);
		return asMap(parent.get(key));
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> asMap(Object value) {
		return (Map<String, Object>) value;
	}
}
