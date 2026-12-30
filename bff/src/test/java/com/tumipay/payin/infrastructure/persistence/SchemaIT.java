package com.tumipay.payin.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.TestcontainersConfiguration;
import javax.sql.DataSource;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class SchemaIT {

	@Autowired
	DataSource dataSource;

	@Autowired
	JdbcClient jdbc;

	@Test
	@DisplayName("schema runs twice without errors")
	void schemaRunsTwiceWithoutErrors() {
		// Checked first: only the application start can have created the tables.
		assertThat(tables()).containsExactlyInAnyOrder("payins", "payin_status_history", "transactions",
				"idempotency_keys", "ledger_entries");

		new ResourceDatabasePopulator(new ClassPathResource("schema.sql")).execute(dataSource);

		assertThat(tables()).hasSize(5);
	}

	private Iterable<String> tables() {
		return jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")
			.query(String.class)
			.list();
	}
}
