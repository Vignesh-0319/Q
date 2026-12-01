package in.bookwithq.api;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Configuration
class SecurityConfig {
    @Bean BCryptPasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }

    @Bean UserDetailsService users(JdbcClient db) {
        return email -> db.sql("SELECT email,password_hash FROM accounts WHERE email=?")
            .param(Accounts.normalize(email)).query((rs,i) -> User.withUsername(rs.getString(1))
            .password(rs.getString(2)).roles("USER").build()).optional()
            .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
    }

    @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(auth -> auth
            .requestMatchers(org.springframework.http.HttpMethod.GET, "/", "/index.html", "/styles.css", "/app.mjs", "/workspace.mjs", "/motion.mjs", "/locations.mjs", "/api/session", "/api/csrf").permitAll()
            .requestMatchers("/api/accounts", "/error").permitAll().anyRequest().authenticated())
            .requestCache(cache -> cache.disable())
            .exceptionHandling(errors -> errors.authenticationEntryPoint((r,s,e) -> s.setStatus(401)))
            .formLogin(login -> login.loginProcessingUrl("/api/login")
                .successHandler((r,s,a) -> s.setStatus(204)).failureHandler((r,s,e) -> s.setStatus(401)).permitAll())
            .logout(logout -> logout.logoutUrl("/api/logout").logoutSuccessHandler((r,s,a) -> s.setStatus(204)))
            .build();
    }
}

@RestController
@RequestMapping("/api")
class Accounts {
    record Registration(@NotBlank @Email @Size(max=254) String email, @NotBlank @Size(min=12,max=72) String password) {}
    private final JdbcClient db;
    private final BCryptPasswordEncoder encoder;
    Accounts(JdbcClient db, BCryptPasswordEncoder encoder) { this.db=db; this.encoder=encoder; }
    static String normalize(String email) { return email.trim().toLowerCase(Locale.ROOT); }

    @GetMapping("/session") java.util.Map<String,String> session(java.security.Principal principal) {
        return principal == null ? java.util.Map.of() : java.util.Map.of("email",principal.getName());
    }

    @GetMapping("/csrf") CsrfToken csrf(CsrfToken token) { return token; }

    @PostMapping("/accounts") @ResponseStatus(CREATED)
    void register(@Valid @RequestBody Registration account) {
        if (account.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(BAD_REQUEST, "Password exceeds 72 bytes");
        int rows=db.sql("INSERT INTO accounts(email,password_hash) VALUES (?,?) ON CONFLICT(email) DO NOTHING")
            .param(normalize(account.email())).param(encoder.encode(account.password())).update();
        if (rows==0) throw new ResponseStatusException(CONFLICT, "Account could not be created");
    }
}
