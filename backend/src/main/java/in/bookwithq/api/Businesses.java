package in.bookwithq.api;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.DecimalMax;
import org.springframework.jdbc.core.SqlParameterValue;
import java.sql.Types;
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
                   @Pattern(regexp="^$|^[+0-9][0-9(). -]{6,29}$") String phone,
                   @DecimalMin("-90") @DecimalMax("90") Double latitude,
                   @DecimalMin("-180") @DecimalMax("180") Double longitude,
                   Boolean removeLocation) {
        @AssertTrue(message="Provide both business coordinates or remove the location")
        public boolean isLocationValid() {
            return latitude == null ? longitude == null : longitude != null && !Boolean.TRUE.equals(removeLocation);
        }
    }
    record Created(UUID id) {}

    private static SqlParameterValue coordinate(Double coordinate) {
        return new SqlParameterValue(Types.DOUBLE, coordinate);
    }

    private final JdbcClient db;
    Businesses(JdbcClient db) { this.db = db; }

    @GetMapping
    List<Map<String,Object>> profiles(Principal owner) {
        return db.sql("""
            SELECT b.id,b.name,b.category,b.address,b.city,b.description,b.phone,b.latitude,b.longitude FROM businesses b
            JOIN accounts a ON a.id=b.owner_id WHERE a.email=? ORDER BY b.name,b.id
            """).param(owner.getName()).query().listOfRows();
    }

    @PostMapping @ResponseStatus(CREATED)
    Created create(Principal owner, @Valid @RequestBody Profile profile) {
        return new Created(db.sql("""
            INSERT INTO businesses(owner_id,name,category,address,city,description,phone,latitude,longitude)
            SELECT id,?,?,?,?,?,nullif(?,''),?,? FROM accounts WHERE email=? RETURNING id
            """).params(profile.name().trim(),profile.category(),profile.address().trim(),profile.city().trim(),profile.description().trim(),
                profile.phone() == null ? "" : profile.phone().trim(),
                coordinate(profile.latitude()),coordinate(profile.longitude()),owner.getName())
            .query(UUID.class).single());
    }

    @PostMapping("/{id}") @ResponseStatus(NO_CONTENT)
    void update(Principal owner, @PathVariable UUID id, @Valid @RequestBody Profile profile) {
        int updated = db.sql("""
            UPDATE businesses b SET name=?,category=?,address=?,city=?,description=?,phone=nullif(?,''),
                latitude=CASE WHEN ? THEN NULL ELSE coalesce(?,b.latitude) END,
                longitude=CASE WHEN ? THEN NULL ELSE coalesce(?,b.longitude) END
            FROM accounts a
            WHERE a.id=b.owner_id AND a.email=? AND b.id=?
            """).params(profile.name().trim(),profile.category(),profile.address().trim(),profile.city().trim(),profile.description().trim(),
                profile.phone() == null ? "" : profile.phone().trim(),
                Boolean.TRUE.equals(profile.removeLocation()),coordinate(profile.latitude()),
                Boolean.TRUE.equals(profile.removeLocation()),coordinate(profile.longitude()),
                owner.getName(),id).update();
        if (updated == 0) throw new ResponseStatusException(NOT_FOUND);
    }
}
