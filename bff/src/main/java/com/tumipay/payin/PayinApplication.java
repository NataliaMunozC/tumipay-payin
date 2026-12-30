package com.tumipay.payin;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

/** The excluded configuration would create a default user with a password printed in the log. */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class PayinApplication {

	public static void main(String[] args) {
		SpringApplication.run(PayinApplication.class, args);
	}
}
