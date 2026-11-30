package in.bookwithq.api;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api/business/profiles")
class Businesses {
    record Profile(@NotBlank @Size(max=120) String name,
                   @NotBlank @Pattern(regexp="restaurant|healthcare|salon_wellness|repair_services|other") String category,
                   @NotBlank @Size(max=300) String address,
                   @NotBlank @Size(max=100) String city,
                   @NotBlank @Size(max=1000) String description,
                   @Pattern(regexp="^$|^[+0-9][0-9(). -]{6,29}$") String phone) {}
    record Created(UUID id) {}

    private final JdbcClient db;
    Businesses(JdbcClient db) { this.db = db; }

    @GetMapping
    List<Map<String,Object>> profiles(Principal owner) {
        return db.sql("""
            SELECT b.id,b.name,b.category,b.address,b.city,b.description,b.phone FROM businesses b
            JOIN accounts a ON a.id=b.owner_id WHERE a.email=? ORDER BY b.name,b.id
            """).param(owner.getName()).query().listOfRows();
    }

    @PostMapping @ResponseStatus(CREATED)
    Created create(Principal owner, @Valid @RequestBody Profile profile) {
        return new Created(db.sql("""
            INSERT INTO businesses(owner_id,name,category,address,city,description,phone)
            SELECT id,?,?,?,?,?,nullif(?,'') FROM accounts WHERE email=? RETURNING id
            """).params(profile.name().trim(),profile.category(),profile.address().trim(),profile.city().trim(),profile.description().trim(),
                profile.phone() == null ? "" : profile.phone().trim(),owner.getName())
            .query(UUID.class).single());
    }

    @PostMapping("/{id}") @ResponseStatus(NO_CONTENT)
    void update(Principal owner, @PathVariable UUID id, @Valid @RequestBody Profile profile) {
        int updated = db.sql("""
            UPDATE businesses b SET name=?,category=?,address=?,city=?,description=?,phone=nullif(?,'') FROM accounts a
            WHERE a.id=b.owner_id AND a.email=? AND b.id=?
            """).params(profile.name().trim(),profile.category(),profile.address().trim(),profile.city().trim(),profile.description().trim(),
                profile.phone() == null ? "" : profile.phone().trim(),owner.getName(),id).update();
        if (updated == 0) throw new ResponseStatusException(NOT_FOUND);
    }
}
